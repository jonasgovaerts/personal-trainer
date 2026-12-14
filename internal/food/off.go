package food

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Open Food Facts endpoints. They are variables only so tests can point them at
// a local server; they are never derived from user input.
var (
	offProductURL     = "https://world.openfoodfacts.org/api/v2/product/"
	offSearchURL      = "https://search.openfoodfacts.org/search" // Search-a-licious
	offLegacySearch   = "https://world.openfoodfacts.org/cgi/search.pl"
	offProductTimeout = 5 * time.Second
	offSearchTimeout  = 4 * time.Second
)

// offUserAgent is deliberately generic: Open Food Facts asks for an app name, but
// we never send anything that identifies the user or the deployment owner.
const offUserAgent = "PersonalTrainer/1.0 (self-hosted)"

const offMaxBody = 4 << 20 // 4 MB; a product or a page of search hits is far smaller

// errOFFNotFound means Open Food Facts answered but has no usable product.
var errOFFNotFound = errors.New("off: product not found")

// offClient is shared by all Open Food Facts calls. Per-call deadlines come from
// the request context; the client timeout is only a backstop. Redirects are only
// followed within the same host, so a redirect can't send us somewhere else.
var offClient = &http.Client{
	Timeout: 10 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 3 || req.URL.Host != via[0].URL.Host {
			return http.ErrUseLastResponse
		}
		return nil
	},
}

// Fields requested from the product API; keeps responses small.
const offProductFields = "code,product_name,product_name_nl,product_name_en,generic_name,brands," +
	"nutriments,image_front_small_url,image_small_url,categories_tags," +
	"product_quantity_unit,serving_quantity,serving_quantity_unit"

// Fields requested from Search-a-licious (it calls the categories field "categories").
const offSearchFields = "code,product_name,product_name_nl,product_name_en,generic_name,brands," +
	"nutriments,image_front_small_url,categories,product_quantity_unit,serving_quantity,serving_quantity_unit"

// offProduct is the subset of an Open Food Facts product we use. Search-a-licious
// returns brands/categories as lists, the classic API as a string, so those are
// decoded leniently.
type offProduct struct {
	Code                string         `json:"code"`
	ProductName         string         `json:"product_name"`
	ProductNameNL       string         `json:"product_name_nl"`
	ProductNameEN       string         `json:"product_name_en"`
	GenericName         string         `json:"generic_name"`
	Brands              stringOrList   `json:"brands"`
	Nutriments          map[string]any `json:"nutriments"`
	ImageFrontSmall     string         `json:"image_front_small_url"`
	ImageSmall          string         `json:"image_small_url"`
	CategoriesTags      stringOrList   `json:"categories_tags"`
	Categories          stringOrList   `json:"categories"`
	QuantityUnit        string         `json:"product_quantity_unit"`
	ServingQuantity     flexFloat      `json:"serving_quantity"`
	ServingQuantityUnit string         `json:"serving_quantity_unit"`
}

// stringOrList decodes either "a, b" or ["a","b"].
type stringOrList []string

func (s *stringOrList) UnmarshalJSON(b []byte) error {
	var list []string
	if err := json.Unmarshal(b, &list); err == nil {
		*s = list
		return nil
	}
	var one string
	if err := json.Unmarshal(b, &one); err == nil {
		for _, p := range strings.Split(one, ",") {
			if p = strings.TrimSpace(p); p != "" {
				*s = append(*s, p)
			}
		}
		return nil
	}
	*s = nil // null or something unexpected: ignore
	return nil
}

// flexFloat decodes a number or a numeric string ("330", "12,5").
type flexFloat float64

func (f *flexFloat) UnmarshalJSON(b []byte) error {
	if v, ok := toFloat(json.RawMessage(b)); ok {
		*f = flexFloat(v)
	}
	return nil
}

// toFloat converts a JSON number, numeric string or decoded value to float64.
func toFloat(v any) (float64, bool) {
	switch t := v.(type) {
	case float64:
		return t, !math.IsNaN(t) && !math.IsInf(t, 0)
	case json.Number:
		f, err := t.Float64()
		return f, err == nil
	case json.RawMessage:
		var x any
		if err := json.Unmarshal(t, &x); err != nil {
			return 0, false
		}
		return toFloat(x)
	case string:
		s := strings.TrimSpace(strings.ReplaceAll(t, ",", "."))
		if s == "" {
			return 0, false
		}
		f, err := strconv.ParseFloat(s, 64)
		return f, err == nil && !math.IsNaN(f) && !math.IsInf(f, 0)
	}
	return 0, false
}

// nutrient returns the per-100 value of an OFF nutriment, falling back to the
// per-serving value scaled by the serving size in grams/ml.
func (p offProduct) nutrient(key string) (float64, bool) {
	if v, ok := toFloat(p.Nutriments[key+"_100g"]); ok {
		return v, true
	}
	if sq := float64(p.ServingQuantity); sq > 0 {
		if v, ok := toFloat(p.Nutriments[key+"_serving"]); ok {
			return v * 100 / sq, true
		}
	}
	return 0, false
}

// kcal returns energy per 100 in kcal; kJ is converted when kcal is missing.
func (p offProduct) kcal() (float64, bool) {
	if v, ok := p.nutrient("energy-kcal"); ok {
		return v, true
	}
	for _, k := range []string{"energy-kj", "energy"} { // "energy" is in kJ
		if v, ok := p.nutrient(k); ok {
			return v / 4.184, true
		}
	}
	return 0, false
}

func (p offProduct) categories() []string {
	if len(p.CategoriesTags) > 0 {
		return p.CategoriesTags
	}
	return p.Categories
}

// toCache converts the product to a cache row. ok is false when it has no usable
// name or no energy value: those are treated as "not found" rather than cached.
func (p offProduct) toCache(barcode string) (BarcodeProduct, bool) {
	generic := firstNonEmpty(p.ProductName, p.GenericName, p.ProductNameEN, p.ProductNameNL)
	kcal, hasEnergy := p.kcal()
	if generic == "" || !hasEnergy {
		return BarcodeProduct{}, false
	}
	protein, _ := p.nutrient("proteins")
	carbs, _ := p.nutrient("carbohydrates")
	fat, _ := p.nutrient("fat")
	fiber, _ := p.nutrient("fiber")

	bp := BarcodeProduct{
		Barcode:  firstNonEmpty(barcode, p.Code),
		Name:     clip(generic, 200),
		NameNL:   clip(strings.TrimSpace(p.ProductNameNL), 200),
		NameEN:   clip(strings.TrimSpace(p.ProductNameEN), 200),
		Brand:    clip(firstBrand(p.Brands), 100),
		Calories: round1(kcal),
		Protein:  round1(protein),
		Carbs:    round1(carbs),
		Fat:      round1(fat),
		Fiber:    round1(fiber),
		Image:    firstNonEmpty(p.ImageFrontSmall, p.ImageSmall),
		Type:     offType(p),
		Source:   "off",
	}
	if sq := float64(p.ServingQuantity); sq > 0 && sq < 5000 {
		unit := strings.ToLower(p.ServingQuantityUnit)
		if unit == "" || unit == "g" || unit == "ml" {
			bp.ServingGrams = round1(sq)
		}
	}
	return bp, true
}

func offType(p offProduct) string {
	cats := p.categories()
	for _, c := range cats {
		switch strings.ToLower(c) {
		case "en:beverages", "en:waters", "en:alcoholic-beverages", "en:non-alcoholic-beverages", "en:dairy-drinks", "en:milks":
			return "drink"
		}
	}
	if u := strings.ToLower(p.QuantityUnit); u == "ml" || u == "cl" || u == "l" {
		return "drink"
	}
	if len(cats) > 0 {
		return "food" // categorised, and not as a beverage
	}
	return guessType(p.ProductName)
}

// guessType is the old keyword heuristic on a product name, used only when
// nothing better is known. It matches whole words only ("thee", not "steak").
func guessType(name string) string {
	drinks := map[string]bool{"cola": true, "coffee": true, "koffie": true, "soda": true, "juice": true, "sap": true,
		"water": true, "drink": true, "milk": true, "melk": true, "tea": true, "thee": true, "beer": true, "bier": true,
		"wine": true, "wijn": true, "frisdrank": true, "smoothie": true, "limonade": true}
	for _, w := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool { return !unicode.IsLetter(r) }) {
		if drinks[w] {
			return "drink"
		}
	}
	return "food"
}

func firstBrand(b stringOrList) string {
	for _, s := range b {
		s = strings.TrimSpace(s)
		// Search-a-licious returns taxonomy ids such as "xx:albert-heijn".
		if i := strings.Index(s, ":"); i == 2 {
			s = strings.ReplaceAll(s[3:], "-", " ")
		}
		if s != "" {
			return s
		}
	}
	return ""
}

// offGet performs one GET against Open Food Facts and decodes the JSON body.
// The returned error never leaves the server (it is only logged).
func offGet(ctx context.Context, rawURL string, timeout time.Duration, out any) (int, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("User-Agent", offUserAgent)
	req.Header.Set("Accept", "application/json")
	resp, err := offClient.Do(req)
	if err != nil {
		// Log the host and cause only, not the URL with the user's search words.
		var ue *url.Error
		if errors.As(err, &ue) {
			return 0, fmt.Errorf("off: %s %s: %w", req.Method, req.URL.Host, ue.Err)
		}
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		// v2 answers 404 with a JSON body for unknown products; let the caller decide.
		_ = json.NewDecoder(io.LimitReader(resp.Body, offMaxBody)).Decode(out)
		return resp.StatusCode, nil
	}
	if resp.StatusCode != http.StatusOK {
		return resp.StatusCode, fmt.Errorf("off: HTTP %d", resp.StatusCode)
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, offMaxBody)).Decode(out); err != nil {
		return resp.StatusCode, fmt.Errorf("off: decode: %w", err)
	}
	return resp.StatusCode, nil
}

// fetchOFFProduct looks a barcode up on the Open Food Facts v2 API. It returns
// errOFFNotFound when OFF has no usable product, any other error when OFF could
// not be reached or answered garbage.
//
// SSRF: the barcode is spliced into the URL path; callers must have validated it
// against barcodePattern (digits only), so the request can't leave this route.
func fetchOFFProduct(ctx context.Context, barcode string) (BarcodeProduct, error) {
	if !barcodePattern.MatchString(barcode) {
		return BarcodeProduct{}, errOFFNotFound
	}
	u := offProductURL + barcode + "?fields=" + url.QueryEscape(offProductFields)
	var body struct {
		Status  int        `json:"status"`
		Product offProduct `json:"product"`
	}
	code, err := offGet(ctx, u, offProductTimeout, &body)
	if err != nil {
		return BarcodeProduct{}, err
	}
	if code == http.StatusNotFound || body.Status != 1 {
		return BarcodeProduct{}, errOFFNotFound
	}
	bp, ok := body.Product.toCache(barcode)
	if !ok {
		return BarcodeProduct{}, errOFFNotFound
	}
	return bp, nil
}

// searchOFF runs a text search on Search-a-licious and falls back to the classic
// cgi/search.pl when that errors. Results without a name or energy are dropped.
func searchOFF(ctx context.Context, query, lang string, limit int) ([]Product, error) {
	q := offQueryText(query)
	if q == "" {
		return nil, nil
	}
	langs := "en,nl"
	if lang == "nl" {
		langs = "nl,en"
	}

	params := url.Values{}
	params.Set("q", q)
	params.Set("page_size", "24")
	params.Set("langs", langs)
	params.Set("fields", offSearchFields)
	var sal struct {
		Hits []offProduct `json:"hits"`
	}
	products := []offProduct(nil)
	if _, err := offGet(ctx, offSearchURL+"?"+params.Encode(), offSearchTimeout, &sal); err == nil {
		products = sal.Hits
	} else {
		log.Printf("WARN: Search-a-licious failed, trying the classic search: %v", err)
		legacy := url.Values{}
		legacy.Set("search_terms", q)
		legacy.Set("search_simple", "1")
		legacy.Set("action", "process")
		legacy.Set("json", "1")
		legacy.Set("page_size", "24")
		legacy.Set("fields", offProductFields)
		var v1 struct {
			Products []offProduct `json:"products"`
		}
		if _, err := offGet(ctx, offLegacySearch+"?"+legacy.Encode(), offSearchTimeout, &v1); err != nil {
			return nil, err
		}
		products = v1.Products
	}

	out := make([]Product, 0, limit)
	seen := map[string]bool{}
	for _, p := range products {
		bp, ok := p.toCache(p.Code)
		if !ok {
			continue
		}
		pr := bp.toProduct(lang)
		key := normalizeText(pr.Name + "|" + pr.Brand)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, pr)
		if len(out) >= limit {
			break
		}
	}
	return out, nil
}

// offQueryText turns user input into plain search words: Search-a-licious parses
// Lucene syntax, so operators and field filters are stripped.
func offQueryText(q string) string {
	q = strings.Map(func(r rune) rune {
		switch r {
		case ':', '"', '(', ')', '[', ']', '{', '}', '^', '~', '*', '?', '\\', '/', '!', '+', '&', '|', '<', '>', '=':
			return ' '
		}
		return r
	}, q)
	q = strings.Join(strings.Fields(q), " ")
	q = strings.TrimLeft(q, "-")
	return clip(q, 100)
}

func firstNonEmpty(vals ...string) string {
	for _, v := range vals {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return ""
}

func clip(s string, n int) string {
	r := []rune(s)
	if len(r) > n {
		return string(r[:n])
	}
	return s
}

func round1(v float64) float64 { return math.Round(v*10) / 10 }
