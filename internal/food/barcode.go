package food

import (
	"errors"
	"log"
	"net/http"
	"regexp"
	"strings"
	"time"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Product is what barcode lookup, search and label analysis return. Values are
// per 100 g/ml when Basis is "per100", totals for one logged serving when "serving".
// ServingGrams, when set on a per100 product, is a suggested portion in grams/ml.
type Product struct {
	Name         string  `json:"name"`
	Brand        string  `json:"brand,omitempty"`
	Barcode      string  `json:"barcode,omitempty"`
	Calories     float64 `json:"calories"`
	Protein      float64 `json:"protein"`
	Carbs        float64 `json:"carbs"`
	Fat          float64 `json:"fat"`
	Fiber        float64 `json:"fiber"`
	Image        string  `json:"image,omitempty"`
	Type         string  `json:"type"`
	Source       string  `json:"source"` // history | nevo | off | user
	Basis        string  `json:"basis"`  // per100 | serving
	ServingGrams float64 `json:"serving_grams,omitempty"`
}

// offCacheTTL is how long an Open Food Facts row is served before it is refreshed.
const offCacheTTL = 30 * 24 * time.Hour

// barcodePattern accepts EAN/UPC-style codes. It also guards the Open Food Facts
// URL path the barcode is spliced into (SSRF): digits only, nothing else.
var barcodePattern = regexp.MustCompile(`^[0-9]{6,14}$`)

func lang(r *http.Request) string {
	if strings.EqualFold(r.URL.Query().Get("lang"), "nl") {
		return "nl"
	}
	return "en"
}

func productType(t string) string {
	if t == "drink" {
		return "drink"
	}
	return "food"
}

// toProduct picks the name for lang: Dutch when asked for and present, else
// English, else the generic product name. User rows keep the name the user gave.
func (b BarcodeProduct) toProduct(lang string) Product {
	name := b.Name
	if b.Source != "user" {
		if lang == "nl" {
			name = firstNonEmpty(b.NameNL, b.NameEN, b.Name)
		} else {
			name = firstNonEmpty(b.NameEN, b.Name, b.NameNL)
		}
	}
	src := b.Source
	if src != "user" {
		src = "off"
	}
	return Product{
		Name: name, Brand: b.Brand, Barcode: b.Barcode,
		Calories: round1(b.Calories), Protein: round1(b.Protein), Carbs: round1(b.Carbs),
		Fat: round1(b.Fat), Fiber: round1(b.Fiber),
		Image: b.Image, Type: productType(b.Type), Source: src, Basis: "per100",
		ServingGrams: b.ServingGrams,
	}
}

// GetFoodByBarcode returns a product by barcode: from the local cache, else from
// Open Food Facts (and then cached). User-corrected rows always win; Open Food
// Facts rows older than offCacheTTL are refreshed, and served stale if that fails.
func GetFoodByBarcode(w http.ResponseWriter, r *http.Request) {
	barcode := r.URL.Query().Get("barcode")
	// SSRF guard: the barcode becomes part of the outbound Open Food Facts URL.
	if !barcodePattern.MatchString(barcode) {
		respondError(w, http.StatusBadRequest, "Invalid barcode")
		return
	}
	lng := lang(r)

	var cached BarcodeProduct
	err := DB.Where("barcode = ?", barcode).First(&cached).Error
	hasCached := err == nil
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		log.Printf("ERROR: barcode cache read: %v", err)
	}
	if hasCached && (cached.Source == "user" || (cached.FetchedAt != nil && time.Since(*cached.FetchedAt) < offCacheTTL)) {
		respondJSON(w, http.StatusOK, cached.toProduct(lng))
		return
	}

	fresh, err := fetchOFFProduct(r.Context(), barcode)
	switch {
	case err == nil:
		saved := saveOFFProduct(fresh)
		respondJSON(w, http.StatusOK, saved.toProduct(lng))
	case hasCached:
		// Refresh failed (OFF down, or the product vanished there): the stale row
		// is still better than nothing.
		if !errors.Is(err, errOFFNotFound) {
			log.Printf("WARN: Open Food Facts refresh of a cached barcode failed, serving stale row: %v", err)
		}
		respondJSON(w, http.StatusOK, cached.toProduct(lng))
	case errors.Is(err, errOFFNotFound):
		respondError(w, http.StatusNotFound, "Product not found")
	default:
		log.Printf("ERROR: Open Food Facts lookup failed: %v", err)
		respondError(w, http.StatusBadGateway, "Could not reach the food database")
	}
}

// saveOFFProduct upserts an Open Food Facts result. A row a user has corrected in
// the meantime is left alone (the WHERE on the conflict update); then that row is
// what we return.
func saveOFFProduct(p BarcodeProduct) BarcodeProduct {
	now := time.Now()
	p.ID = 0
	p.Source = "off"
	p.FetchedAt = &now
	p.UpdatedAt = now
	err := DB.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "barcode"}},
		DoUpdates: clause.AssignmentColumns([]string{"name", "name_nl", "name_en", "brand", "calories", "protein",
			"carbs", "fat", "fiber", "serving_grams", "type", "image", "source", "fetched_at", "updated_at"}),
		Where: clause.Where{Exprs: []clause.Expression{clause.Neq{Column: clause.Column{Table: "barcode_products", Name: "source"}, Value: "user"}}},
	}).Create(&p).Error
	if err != nil {
		log.Printf("ERROR: barcode cache write: %v", err)
		return p
	}
	var stored BarcodeProduct
	if err := DB.Where("barcode = ?", p.Barcode).First(&stored).Error; err == nil && stored.Source == "user" {
		return stored
	}
	return p
}

// saveUserProduct records the per-100 values of a product the user just logged by
// barcode. These rows are authoritative and never overwritten by Open Food Facts.
// Without a portion weight the per-100 values are unknown, so nothing is cached.
func saveUserProduct(l NutritionLog) {
	if !barcodePattern.MatchString(l.Barcode) || l.PortionGrams <= 0 || strings.TrimSpace(l.Name) == "" {
		return
	}
	f := 100.0 / l.PortionGrams
	now := time.Now()
	p := BarcodeProduct{
		Barcode:   l.Barcode,
		Name:      clip(strings.TrimSpace(l.Name), 200),
		Calories:  round1(float64(l.Calories) * f),
		Protein:   round1(l.Protein * f),
		Carbs:     round1(l.Carbs * f),
		Fat:       round1(l.Fat * f),
		Fiber:     round1(l.Fiber * f),
		Type:      productType(l.Type),
		Source:    "user",
		FetchedAt: &now,
		UpdatedAt: now,
	}
	// Brand and image (from an earlier OFF lookup) are kept.
	err := DB.Clauses(clause.OnConflict{
		Columns: []clause.Column{{Name: "barcode"}},
		DoUpdates: clause.AssignmentColumns([]string{"name", "calories", "protein", "carbs", "fat", "fiber",
			"type", "source", "fetched_at", "updated_at"}),
	}).Create(&p).Error
	if err != nil {
		log.Printf("ERROR: barcode cache write (user): %v", err)
	}
}
