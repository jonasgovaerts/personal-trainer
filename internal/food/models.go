package food

import "time"

// NutritionLog represents a food or drink item logged by the user.
type NutritionLog struct {
	ID           uint      `json:"id" gorm:"primarykey"`
	UserID       uint      `json:"user_id"`
	Barcode      string    `json:"barcode" gorm:"size:100"`
	Name         string    `json:"name" gorm:"not null"`
	Calories     int       `json:"calories" gorm:"not null"`
	Protein      float64   `json:"protein"`
	Carbs        float64   `json:"carbs"`
	Fat          float64   `json:"fat"`
	Fiber        float64   `json:"fiber"`
	PortionGrams float64   `json:"portion_grams"`
	Type         string    `json:"type" gorm:"size:20"` // 'food' or 'drink'
	Meal         string    `json:"meal" gorm:"size:50"` // 'breakfast', 'lunch', 'dinner', 'snack'
	Timestamp    time.Time `json:"timestamp" gorm:"default:CURRENT_TIMESTAMP"`
}

// Meal is a reusable meal composed of multiple food items.
type Meal struct {
	ID        uint       `json:"id" gorm:"primarykey"`
	UserID    uint       `json:"user_id" gorm:"index"`
	Name      string     `json:"name" gorm:"not null;size:100"`
	Servings  float64    `json:"servings" gorm:"default:1"`
	Items     []MealItem `json:"items" gorm:"foreignKey:MealID;constraint:OnDelete:CASCADE"`
	CreatedAt time.Time  `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// MealItem is a single food item within a saved Meal, with values for the stored portion.
type MealItem struct {
	ID           uint    `json:"id" gorm:"primarykey"`
	MealID       uint    `json:"meal_id" gorm:"index"`
	Barcode      string  `json:"barcode" gorm:"size:100"`
	Name         string  `json:"name" gorm:"not null"`
	Calories     int     `json:"calories"`
	Protein      float64 `json:"protein"`
	Carbs        float64 `json:"carbs"`
	Fat          float64 `json:"fat"`
	Fiber        float64 `json:"fiber"`
	PortionGrams float64 `json:"portion_grams"`
	Type         string  `json:"type" gorm:"size:20"`
}

// WaterLog is a single hydration entry in millilitres.
type WaterLog struct {
	ID        uint      `json:"id" gorm:"primarykey"`
	UserID    uint      `json:"user_id" gorm:"index"`
	ML        int       `json:"ml"`
	Timestamp time.Time `json:"timestamp" gorm:"default:CURRENT_TIMESTAMP"`
}

// BarcodeProduct caches a product by barcode (values per 100 g or 100 ml).
//
// Source "off" rows come from Open Food Facts and are refreshed after offCacheTTL.
// Source "user" rows were logged/corrected by a user and are never overwritten by
// Open Food Facts. Rows from before the Source column existed were all written by
// LogNutrition, hence the "user" default.
type BarcodeProduct struct {
	ID           uint       `json:"id" gorm:"primarykey"`
	Barcode      string     `json:"barcode" gorm:"uniqueIndex;not null;size:100"`
	Name         string     `json:"name" gorm:"not null"`
	NameNL       string     `json:"name_nl"`
	NameEN       string     `json:"name_en"`
	Brand        string     `json:"brand"`
	Calories     float64    `json:"calories"`
	Protein      float64    `json:"protein"`
	Carbs        float64    `json:"carbs"`
	Fat          float64    `json:"fat"`
	Fiber        float64    `json:"fiber"`
	ServingGrams float64    `json:"serving_grams"`
	Type         string     `json:"type" gorm:"size:20"`
	Image        string     `json:"image"`
	Source       string     `json:"source" gorm:"size:10;not null;default:user"`
	FetchedAt    *time.Time `json:"fetched_at"`
	CreatedAt    time.Time  `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
	UpdatedAt    time.Time  `json:"updated_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// NevoFood is one generic food from NEVO, the Dutch food composition table
// (NEVO online version 2025/9.0, RIVM, Bilthoven). Values are per 100 g.
// SearchNL/SearchEN/SearchSyn hold the lowercased, accent-stripped names used for
// search; SearchSyn lists the Dutch synonyms as "| alt1 | alt2 |" so a whole
// alternative can be matched. Type is "drink" or "food", decided at import.
type NevoFood struct {
	ID        uint    `json:"id" gorm:"primarykey"`
	Code      int     `json:"code" gorm:"uniqueIndex;not null"`
	NameNL    string  `json:"name_nl" gorm:"not null"`
	NameEN    string  `json:"name_en"`
	Synonym   string  `json:"synonym_nl"`
	GroupNL   string  `json:"group_nl"`
	GroupEN   string  `json:"group_en"`
	Calories  float64 `json:"calories"`
	Protein   float64 `json:"protein"`
	Carbs     float64 `json:"carbs"`
	Fat       float64 `json:"fat"`
	Fiber     float64 `json:"fiber"`
	Sugar     float64 `json:"sugar"`
	Salt      float64 `json:"salt"`
	SearchNL  string  `json:"-" gorm:"not null;default:''"`
	SearchEN  string  `json:"-" gorm:"not null;default:''"`
	SearchSyn string  `json:"-" gorm:"not null;default:''"`
	Type      string  `json:"type" gorm:"size:10;not null;default:food"`
}

// ImportMeta remembers the checksum of the last successful data import (e.g.
// "nevo"), so an unchanged file is not imported again on every start.
type ImportMeta struct {
	Name       string    `gorm:"primaryKey;size:50"`
	Checksum   string    `gorm:"size:64;not null"`
	Rows       int       `gorm:"not null"`
	ImportedAt time.Time `gorm:"not null"`
}

// Models lists the tables food migrates.
var Models = []interface{}{&NutritionLog{}, &Meal{}, &MealItem{}, &WaterLog{}, &BarcodeProduct{}, &NevoFood{}, &ImportMeta{}}
