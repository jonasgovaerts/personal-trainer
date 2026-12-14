package food

import (
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
	"unicode"

	"gorm.io/gorm"
)

const (
	searchLimit     = 25 // results returned in total
	historyLimit    = 8  // the user's own foods, shown first
	offFillBelow    = 8  // ask Open Food Facts only when we have fewer local results
	maxQueryRunes   = 100
	maxSearchTokens = 5
)

// trgmEnabled is set when the pg_trgm extension is available; without it search
// falls back to plain LIKE matching.
var trgmEnabled atomic.Bool

// accentPairs maps accented letters to their base letter. The same table is used
// in Go (normalizeText) and in SQL (translate), so both sides compare alike.
var accentPairs = [][2]rune{
	{'á', 'a'}, {'à', 'a'}, {'â', 'a'}, {'ä', 'a'}, {'ã', 'a'}, {'å', 'a'}, {'ā', 'a'},
	{'é', 'e'}, {'è', 'e'}, {'ê', 'e'}, {'ë', 'e'}, {'ē', 'e'},
	{'í', 'i'}, {'ì', 'i'}, {'î', 'i'}, {'ï', 'i'},
	{'ó', 'o'}, {'ò', 'o'}, {'ô', 'o'}, {'ö', 'o'}, {'õ', 'o'}, {'ø', 'o'},
	{'ú', 'u'}, {'ù', 'u'}, {'û', 'u'}, {'ü', 'u'},
	{'ý', 'y'}, {'ÿ', 'y'}, {'ç', 'c'}, {'ñ', 'n'},
}

var (
	accentMap            = map[rune]rune{}
	accentFrom, accentTo string
)

func init() {
	var from, to strings.Builder
	for _, p := range accentPairs {
		accentMap[p[0]] = p[1]
		from.WriteRune(p[0])
		to.WriteRune(p[1])
	}
	accentFrom, accentTo = from.String(), to.String()
}

// normalizeText lowercases, strips accents and collapses whitespace.
func normalizeText(s string) string {
	s = strings.Map(func(r rune) rune {
		r = unicode.ToLower(r)
		if b, ok := accentMap[r]; ok {
			return b
		}
		return r
	}, s)
	return strings.Join(strings.Fields(s), " ")
}

// escapeLike escapes LIKE wildcards (the value itself is always a bind parameter).
func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// PrepareDB enables trigram search when possible. Run it after migration. Failing
// to create the extension (no permission) only downgrades search to LIKE.
func PrepareDB(db *gorm.DB) {
	if err := db.Exec("CREATE EXTENSION IF NOT EXISTS pg_trgm").Error; err != nil {
		log.Printf("WARN: could not enable pg_trgm (%v); food search falls back to LIKE", err)
	}
	var n int64
	if err := db.Raw("SELECT count(*) FROM pg_extension WHERE extname = 'pg_trgm'").Scan(&n).Error; err != nil || n == 0 {
		trgmEnabled.Store(false)
		return
	}
	for _, stmt := range []string{
		"CREATE INDEX IF NOT EXISTS idx_nevo_foods_search_nl_trgm ON nevo_foods USING gin (search_nl gin_trgm_ops)",
		"CREATE INDEX IF NOT EXISTS idx_nevo_foods_search_en_trgm ON nevo_foods USING gin (search_en gin_trgm_ops)",
		"CREATE INDEX IF NOT EXISTS idx_nevo_foods_search_syn_trgm ON nevo_foods USING gin (search_syn gin_trgm_ops)",
	} {
		if err := db.Exec(stmt).Error; err != nil {
			log.Printf("WARN: trigram index: %v", err)
		}
	}
	trgmEnabled.Store(true)
	log.Printf("INFO: pg_trgm available, trigram food search enabled")
}

// tokenFilter builds "(col LIKE @t0 AND col LIKE @t1 ...)" for the query words.
// Column expressions come from code, never from input; the words are parameters.
func tokenFilter(col string, tokens []string) string {
	parts := make([]string, len(tokens))
	for i := range tokens {
		parts[i] = fmt.Sprintf("%s LIKE @t%d", col, i)
	}
	return "(" + strings.Join(parts, " AND ") + ")"
}

func searchArgs(nq string, tokens []string) map[string]any {
	args := map[string]any{
		"q":      nq,
		"prefix": escapeLike(nq) + "%",
		"word":   "% " + escapeLike(nq) + "%",
		"like":   "%" + escapeLike(nq) + "%",
		"from":   accentFrom,
		"to":     accentTo,
	}
	for i, t := range tokens {
		args[fmt.Sprintf("t%d", i)] = "%" + escapeLike(t) + "%"
	}
	return args
}

func queryTokens(nq string) []string {
	tokens := strings.Fields(nq)
	if len(tokens) > maxSearchTokens {
		tokens = tokens[:maxSearchTokens]
	}
	return tokens
}

type historyRow struct {
	Name         string
	Barcode      string
	Calories     int
	Protein      float64
	Carbs        float64
	Fat          float64
	Fiber        float64
	PortionGrams float64
	Type         string
	Cnt          int
	LastAt       time.Time
}

// searchHistory returns foods this user logged before whose name matches, one per
// name (latest entry's values), most frequent then most recent first.
func searchHistory(userID uint, nq string) ([]Product, error) {
	tokens := queryTokens(nq)
	match := tokenFilter("k", tokens)
	if trgmEnabled.Load() {
		match = "(" + match + " OR word_similarity(@q, k) >= 0.6)"
	}
	sql := `
SELECT name, barcode, calories, protein, carbs, fat, fiber, portion_grams, type, cnt, last_at FROM (
  SELECT DISTINCT ON (k) name, barcode, calories, protein, carbs, fat, fiber, portion_grams, type,
         count(*) OVER (PARTITION BY k) AS cnt, max(timestamp) OVER (PARTITION BY k) AS last_at
  FROM (SELECT *, translate(lower(name), @from, @to) AS k FROM nutrition_logs WHERE user_id = @uid) l
  WHERE ` + match + `
  ORDER BY k, timestamp DESC
) t ORDER BY cnt DESC, last_at DESC LIMIT @limit`
	args := searchArgs(nq, tokens)
	args["uid"] = userID
	args["limit"] = historyLimit

	var rows []historyRow
	if err := DB.Raw(sql, args).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]Product, 0, len(rows))
	for _, h := range rows {
		p := Product{Name: h.Name, Barcode: h.Barcode, Type: productType(h.Type), Source: "history"}
		if !barcodePattern.MatchString(p.Barcode) {
			p.Barcode = ""
		}
		if h.PortionGrams > 0 {
			f := 100 / h.PortionGrams
			p.Basis = "per100"
			p.ServingGrams = round1(h.PortionGrams)
			p.Calories, p.Protein, p.Carbs = round1(float64(h.Calories)*f), round1(h.Protein*f), round1(h.Carbs*f)
			p.Fat, p.Fiber = round1(h.Fat*f), round1(h.Fiber*f)
		} else {
			p.Basis = "serving"
			p.Calories, p.Protein, p.Carbs = float64(h.Calories), round1(h.Protein), round1(h.Carbs)
			p.Fat, p.Fiber = round1(h.Fat), round1(h.Fiber)
		}
		out = append(out, p)
	}
	return out, nil
}

// nevoRank lists the match tiers for NEVO search, best first. For Dutch, a
// synonym match ranks just below the same kind of name match, so "bananen" (a
// synonym of Banaan) beats "Bananenbrood" (a name that merely starts with it).
// Column names are constants; the values are bind parameters.
func nevoRank(lng string) []string {
	nameExact := func(c string) string { return c + " = @q" }
	firstWord := func(c string) string { return c + " LIKE @firstword" } // "yoghurt volle", not "yoghurtdrank"
	prefix := func(c string) string { return c + " LIKE @prefix" }
	word := func(c string) string { return c + " LIKE @word" }
	like := func(c string) string { return c + " LIKE @like" }
	const synExact, synFirstWord, synPrefix = "search_syn LIKE @synexact", "search_syn LIKE @synfirstword", "search_syn LIKE @synprefix"
	if lng == "en" {
		return []string{
			nameExact("search_en"), firstWord("search_en"), prefix("search_en"), word("search_en"),
			nameExact("search_nl"), synExact, firstWord("search_nl"), synFirstWord, prefix("search_nl"), synPrefix,
			word("search_nl"), word("search_syn"),
			like("search_en"), like("search_nl"), like("search_syn"),
		}
	}
	return []string{
		nameExact("search_nl"), synExact, firstWord("search_nl"), synFirstWord, prefix("search_nl"), synPrefix,
		word("search_nl"), word("search_syn"),
		nameExact("search_en") + " OR " + prefix("search_en"), word("search_en"),
		like("search_nl"), like("search_syn"), like("search_en"),
	}
}

// searchNevo returns NEVO foods matching the query (name in either language or a
// Dutch synonym), ranked by nevoRank, then by trigram similarity when pg_trgm is
// available, then shorter names first.
func searchNevo(nq, lng string, limit int) ([]Product, error) {
	if limit <= 0 {
		return nil, nil
	}
	primaryName := "name_nl"
	if lng == "en" {
		primaryName = "name_en"
	}
	tokens := queryTokens(nq)
	where := tokenFilter("search_nl", tokens) + " OR " + tokenFilter("search_en", tokens) + " OR " + tokenFilter("search_syn", tokens)
	order := ""
	if trgmEnabled.Load() {
		where += " OR @q <% search_nl OR @q <% search_en OR @q <% search_syn"
		order = ", GREATEST(word_similarity(@q, search_nl), word_similarity(@q, search_en), word_similarity(@q, search_syn)) DESC"
	}
	var rank strings.Builder
	rank.WriteString("CASE")
	tiers := nevoRank(lng)
	for i, cond := range tiers {
		fmt.Fprintf(&rank, " WHEN %s THEN %d", cond, i)
	}
	fmt.Fprintf(&rank, " ELSE %d END", len(tiers))

	sql := fmt.Sprintf(`
SELECT * FROM nevo_foods
WHERE %s
ORDER BY %s%s, length(%s), %s
LIMIT @limit`, where, rank.String(), order, primaryName, primaryName)
	args := searchArgs(nq, tokens)
	args["synexact"] = "%| " + escapeLike(nq) + " |%"
	args["synprefix"] = "%| " + escapeLike(nq) + "%"
	args["firstword"] = escapeLike(nq) + " %"
	args["synfirstword"] = "%| " + escapeLike(nq) + " %"
	args["limit"] = limit

	var rows []NevoFood
	if err := DB.Raw(sql, args).Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := make([]Product, 0, len(rows))
	for _, n := range rows {
		out = append(out, n.toProduct(lng))
	}
	return out, nil
}

func (n NevoFood) toProduct(lng string) Product {
	name := firstNonEmpty(n.NameNL, n.NameEN)
	if lng == "en" {
		name = firstNonEmpty(n.NameEN, n.NameNL)
	}
	return Product{
		Name: name, Calories: round1(n.Calories), Protein: round1(n.Protein), Carbs: round1(n.Carbs),
		Fat: round1(n.Fat), Fiber: round1(n.Fiber), Type: productType(n.Type), Source: "nevo", Basis: "per100",
	}
}

// SearchFood searches the user's own history, then NEVO, then Open Food Facts
// (only when the local sources have few results). Open Food Facts being down is
// not an error unless there is nothing else to show.
func SearchFood(w http.ResponseWriter, r *http.Request) {
	q := clip(strings.TrimSpace(r.URL.Query().Get("q")), maxQueryRunes)
	nq := normalizeText(q)
	if nq == "" {
		respondError(w, http.StatusBadRequest, "Search query is required")
		return
	}
	lng := lang(r)

	results := make([]Product, 0, searchLimit)
	seenName := map[string]bool{}
	seenBarcode := map[string]bool{}
	add := func(p Product) {
		if len(results) >= searchLimit {
			return
		}
		key := normalizeText(p.Name + "|" + p.Brand)
		if seenName[key] || (p.Barcode != "" && seenBarcode[p.Barcode]) {
			return
		}
		seenName[key] = true
		if p.Barcode != "" {
			seenBarcode[p.Barcode] = true
		}
		results = append(results, p)
	}

	if hist, err := searchHistory(GetCurrentUser(r).ID, nq); err != nil {
		log.Printf("ERROR: food search (history): %v", err)
	} else {
		for _, p := range hist {
			add(p)
		}
	}
	if nevo, err := searchNevo(nq, lng, searchLimit-len(results)); err != nil {
		log.Printf("ERROR: food search (NEVO): %v", err)
	} else {
		for _, p := range nevo {
			add(p)
		}
	}

	offFailed := false
	if len(results) < offFillBelow {
		off, err := searchOFF(r.Context(), q, lng, searchLimit-len(results))
		if err != nil {
			offFailed = true
			log.Printf("WARN: food search (Open Food Facts): %v", err)
		}
		for _, p := range off {
			add(p)
		}
	}

	if len(results) == 0 && offFailed {
		respondError(w, http.StatusBadGateway, "Could not reach the food database")
		return
	}
	respondJSON(w, http.StatusOK, results)
}
