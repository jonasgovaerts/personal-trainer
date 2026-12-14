package food

import (
	"bytes"
	"crypto/sha256"
	"encoding/csv"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// NEVO is the Dutch food composition table published by RIVM. The CSV is not in
// the repository: the operator downloads it from nevo-online.rivm.nl and points
// NEVO_CSV at it. Licence: free to use, users may not be charged for it, and the
// source must be cited as below.
const NevoAttribution = "NEVO online version 2025/9.0, RIVM, Bilthoven"

const nevoMetaName = "nevo"

// maxNevoFile bounds what we read into memory (the official file is a few MB).
const maxNevoFile = 64 << 20

// nevoColumns holds the column index of each field we use (-1 = absent).
type nevoColumns struct {
	code, nameNL, nameEN, synonym, quantity, groupNL, groupEN int
	kcal, kj, prot, cho, fat, fibt, sugar, na                 int
}

func findNevoColumns(header []string) (nevoColumns, error) {
	c := nevoColumns{-1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1}
	set := func(dst *int, i int) {
		if *dst < 0 {
			*dst = i
		}
	}
	for i, raw := range header {
		h := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(raw, "\ufeff")))
		switch {
		case strings.Contains(h, "nevo-code") || strings.Contains(h, "nevo code") || strings.Contains(h, "nevocode") || h == "code":
			set(&c.code, i)
		case strings.Contains(h, "voedingsmiddelnaam") || strings.Contains(h, "dutch food name") || strings.Contains(h, "dutch name"):
			set(&c.nameNL, i)
		case strings.Contains(h, "engelse naam") || strings.Contains(h, "food name") || strings.Contains(h, "english name"):
			set(&c.nameEN, i)
		case strings.Contains(h, "synoniem") || strings.Contains(h, "synonym"):
			set(&c.synonym, i)
		case strings.Contains(h, "hoeveelheid") || strings.Contains(h, "quantity"):
			set(&c.quantity, i)
		case strings.Contains(h, "voedingsmiddelgroep"):
			set(&c.groupNL, i)
			if strings.Contains(h, "food group") {
				set(&c.groupEN, i)
			}
		case strings.Contains(h, "food group"):
			set(&c.groupEN, i)
		}
		// Nutrient columns are headed by their NEVO component code, possibly
		// followed by a unit: "ENERCC", "ENERCC (kcal)", "PROT [g]".
		words := strings.FieldsFunc(h, func(r rune) bool {
			return r == ' ' || r == '(' || r == '[' || r == '/' || r == '_'
		})
		if len(words) == 0 {
			continue
		}
		switch strings.ToUpper(words[0]) {
		case "ENERCC":
			set(&c.kcal, i)
		case "ENERCJ":
			set(&c.kj, i)
		case "PROT":
			set(&c.prot, i)
		case "CHO":
			set(&c.cho, i)
		case "FAT":
			set(&c.fat, i)
		case "FIBT":
			set(&c.fibt, i)
		case "SUGAR":
			set(&c.sugar, i)
		case "NA":
			set(&c.na, i)
		}
	}
	if c.groupEN < 0 {
		c.groupEN = c.groupNL
	}
	if c.code < 0 || c.nameNL < 0 {
		return c, errors.New("nevo: no NEVO-code or Dutch name column in the header")
	}
	if c.kcal < 0 && c.kj < 0 {
		return c, errors.New("nevo: no ENERCC/ENERCJ energy column in the header")
	}
	return c, nil
}

// detectDelimiter picks the most frequent of | ; tab , in the header line,
// ignoring anything inside double quotes.
func detectDelimiter(line string) rune {
	counts := map[rune]int{}
	inQuote := false
	for _, r := range line {
		switch {
		case r == '"':
			inQuote = !inQuote
		case !inQuote && (r == '|' || r == ';' || r == '\t' || r == ','):
			counts[r]++
		}
	}
	best, bestN := ',', 0
	for _, r := range []rune{'|', ';', '\t', ','} {
		if counts[r] > bestN {
			best, bestN = r, counts[r]
		}
	}
	return best
}

// nevoNumber parses a NEVO value: decimal comma or point; blank, "", "-", "tr"
// (trace) and other non-numbers count as 0.
func nevoNumber(s string) float64 {
	s = strings.TrimSpace(strings.Trim(strings.TrimSpace(s), `"`))
	if s == "" {
		return 0
	}
	s = strings.ReplaceAll(s, ",", ".")
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || f < 0 {
		return 0
	}
	return f
}

// cp1252High maps bytes 0x80-0x9F of Windows-1252 to Unicode; other bytes are Latin-1.
var cp1252High = [32]rune{
	'€', 0x81, '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', 0x8D, 'Ž', 0x8F,
	0x90, '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', 0x9D, 'ž', 'Ÿ',
}

// toUTF8 returns data as UTF-8, decoding it as Windows-1252 when it isn't valid
// UTF-8 already (NEVO exports have been published in both).
func toUTF8(data []byte) []byte {
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))
	if utf8.Valid(data) {
		return data
	}
	var b strings.Builder
	b.Grow(len(data) + len(data)/8)
	for _, c := range data {
		switch {
		case c < 0x80:
			b.WriteByte(c)
		case c < 0xA0:
			b.WriteRune(cp1252High[c-0x80])
		default:
			b.WriteRune(rune(c))
		}
	}
	return []byte(b.String())
}

// synonymSearch normalises the NEVO synonym field, whose alternatives are
// separated by "/", into "| alt1 | alt2 |" (empty when there are none).
func synonymSearch(syn string) string {
	var alts []string
	for _, a := range strings.Split(syn, "/") {
		if a = normalizeText(a); a != "" {
			alts = append(alts, a)
		}
	}
	if len(alts) == 0 {
		return ""
	}
	return "| " + strings.Join(alts, " | ") + " |"
}

// drinkHeads are first words that make a NEVO food a drink. NEVO names start with
// the head noun ("Melk halfvolle", "Sap appel-", "Drink soja-"), so only the first
// word of the name and of each synonym is checked: "Aardappelpuree ... m melk" and
// "Chocolade melk-" stay food.
var drinkHeads = map[string]bool{
	"melk": true, "drink": true, "drank": true, "sap": true, "thee": true, "koffie": true,
	"limonade": true, "frisdrank": true, "smoothie": true, "bier": true, "wijn": true, "cola": true,
}

func isDrinkHead(w string) bool {
	w = strings.Trim(w, "-,.()")
	switch {
	case drinkHeads[w]:
		return true
	case strings.HasSuffix(w, "drank"), strings.HasSuffix(w, "drink"), strings.HasPrefix(w, "drink"):
		return true // yoghurtdrank, sojadrink, drinkyoghurt
	case len(w) > 4 && (strings.HasSuffix(w, "melk") || strings.HasSuffix(w, "sap")):
		return true // karnemelk, chocolademelk, appelsap (not "melkchocolade")
	}
	return false
}

// nevoType is "drink" for the beverage food groups, foods measured per 100 ml,
// and names/synonyms headed by a drink word; otherwise "food".
func nevoType(f NevoFood, quantity string) string {
	if strings.Contains(strings.ToLower(quantity), "ml") {
		return "drink"
	}
	switch strings.ToLower(strings.TrimSpace(f.GroupEN)) {
	case "non-alcoholic beverages", "alcoholic beverages":
		return "drink"
	}
	switch strings.ToLower(strings.TrimSpace(f.GroupNL)) {
	case "niet-alcoholische dranken", "alcoholische dranken":
		return "drink"
	}
	heads := []string{f.NameNL}
	heads = append(heads, strings.Split(f.Synonym, "/")...)
	for _, h := range heads {
		if words := strings.Fields(normalizeText(h)); len(words) > 0 && isDrinkHead(words[0]) {
			return "drink"
		}
	}
	return "food"
}

// ParseNevoCSV reads a NEVO-online CSV export. It finds columns by header, so the
// column order does not matter, and skips rows without a numeric NEVO code (such
// as a row of units under the header).
func ParseNevoCSV(r io.Reader) ([]NevoFood, error) {
	data, err := io.ReadAll(io.LimitReader(r, maxNevoFile+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxNevoFile {
		return nil, errors.New("nevo: file too large")
	}
	data = toUTF8(data)
	firstLine, _, _ := strings.Cut(string(data), "\n")

	cr := csv.NewReader(bytes.NewReader(data))
	cr.Comma = detectDelimiter(firstLine)
	cr.LazyQuotes = true
	cr.FieldsPerRecord = -1
	cr.ReuseRecord = false

	header, err := cr.Read()
	if err != nil {
		return nil, fmt.Errorf("nevo: read header: %w", err)
	}
	cols, err := findNevoColumns(header)
	if err != nil {
		return nil, err
	}

	field := func(rec []string, i int) string {
		if i < 0 || i >= len(rec) {
			return ""
		}
		return strings.TrimSpace(rec[i])
	}
	num := func(rec []string, i int) float64 { return nevoNumber(field(rec, i)) }

	seen := map[int]bool{}
	var out []NevoFood
	for line := 2; ; line++ {
		rec, err := cr.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("nevo: line %d: %w", line, err)
		}
		code, err := strconv.Atoi(strings.Trim(field(rec, cols.code), `"`))
		if err != nil || code <= 0 || seen[code] {
			continue // units row, blank line or duplicate
		}
		nameNL := field(rec, cols.nameNL)
		if nameNL == "" {
			continue
		}
		seen[code] = true
		kcal := num(rec, cols.kcal)
		if cols.kcal < 0 || (field(rec, cols.kcal) == "" && cols.kj >= 0) {
			kcal = num(rec, cols.kj) / 4.184
		}
		f := NevoFood{
			Code:     code,
			NameNL:   clip(nameNL, 255),
			NameEN:   clip(field(rec, cols.nameEN), 255),
			Synonym:  clip(field(rec, cols.synonym), 255),
			GroupNL:  clip(field(rec, cols.groupNL), 255),
			GroupEN:  clip(field(rec, cols.groupEN), 255),
			Calories: round1(kcal),
			Protein:  round1(num(rec, cols.prot)),
			Carbs:    round1(num(rec, cols.cho)),
			Fat:      round1(num(rec, cols.fat)),
			Fiber:    round1(num(rec, cols.fibt)),
			Sugar:    round1(num(rec, cols.sugar)),
			Salt:     round1(num(rec, cols.na) * 2.5 / 1000), // sodium mg → salt g
		}
		f.SearchNL = normalizeText(f.NameNL)
		f.SearchEN = normalizeText(f.NameEN)
		f.SearchSyn = synonymSearch(f.Synonym)
		f.Type = nevoType(f, field(rec, cols.quantity))
		out = append(out, f)
	}
	if len(out) == 0 {
		return nil, errors.New("nevo: no food rows found")
	}
	return out, nil
}

// ImportNevoFile imports the NEVO CSV at path (upsert by NEVO code, so it is
// idempotent; codes missing from the file are removed). Unless force is set, an import is skipped when the file's checksum
// matches the last successful one. It returns the number of rows written.
func ImportNevoFile(db *gorm.DB, path string, force bool) (int, error) {
	f, err := os.Open(path)
	if err != nil {
		return 0, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxNevoFile+1))
	if err != nil {
		return 0, err
	}
	sum := sha256.Sum256(data)
	checksum := hex.EncodeToString(sum[:])

	if !force {
		var meta ImportMeta
		if err := db.Where("name = ?", nevoMetaName).First(&meta).Error; err == nil && meta.Checksum == checksum {
			log.Printf("INFO: NEVO file unchanged since %s (%d foods), not re-importing", meta.ImportedAt.Format(time.RFC3339), meta.Rows)
			return 0, nil
		}
	}

	foods, err := ParseNevoCSV(bytes.NewReader(data))
	if err != nil {
		return 0, err
	}
	err = db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Clauses(clause.OnConflict{
			Columns: []clause.Column{{Name: "code"}},
			DoUpdates: clause.AssignmentColumns([]string{"name_nl", "name_en", "synonym", "group_nl", "group_en", "calories",
				"protein", "carbs", "fat", "fiber", "sugar", "salt", "search_nl", "search_en", "search_syn", "type"}),
		}).CreateInBatches(foods, 250).Error; err != nil {
			return err
		}
		// The file is the whole table: drop foods it no longer contains.
		codes := make([]int, len(foods))
		for i, f := range foods {
			codes[i] = f.Code
		}
		if err := tx.Where("code NOT IN ?", codes).Delete(&NevoFood{}).Error; err != nil {
			return err
		}
		return tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&ImportMeta{
			Name: nevoMetaName, Checksum: checksum, Rows: len(foods), ImportedAt: time.Now(),
		}).Error
	})
	if err != nil {
		return 0, err
	}
	return len(foods), nil
}

// StartNevoImport imports NEVO_CSV in the background when it changed since the
// last import, so a large file never delays startup. Failures are only logged.
func StartNevoImport(db *gorm.DB, path string) {
	if strings.TrimSpace(path) == "" {
		return
	}
	go func() {
		start := time.Now()
		n, err := ImportNevoFile(db, path, false)
		switch {
		case err != nil:
			log.Printf("ERROR: NEVO import failed: %v", err)
		case n > 0:
			log.Printf("INFO: NEVO import done: %d foods in %s (%s)", n, time.Since(start).Round(time.Millisecond), NevoAttribution)
		}
	}()
}
