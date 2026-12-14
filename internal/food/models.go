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

// BarcodeProduct is a cached or user-corrected product mapping (values per 100 g).
type BarcodeProduct struct {
	ID        uint      `json:"id" gorm:"primarykey"`
	Barcode   string    `json:"barcode" gorm:"uniqueIndex;not null;size:100"`
	Name      string    `json:"name" gorm:"not null"`
	Brand     string    `json:"brand"`
	Calories  float64   `json:"calories"`
	Protein   float64   `json:"protein"`
	Carbs     float64   `json:"carbs"`
	Fat       float64   `json:"fat"`
	Fiber     float64   `json:"fiber"`
	Type      string    `json:"type" gorm:"size:20"`
	Image     string    `json:"image"`
	CreatedAt time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
	UpdatedAt time.Time `json:"updated_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// Models lists the tables food migrates.
var Models = []interface{}{&NutritionLog{}, &Meal{}, &MealItem{}, &WaterLog{}, &BarcodeProduct{}}
