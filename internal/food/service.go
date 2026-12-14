// Package food is the nutrition service: food log, saved meals, water, barcode
// lookup (cached Open Food Facts), text search (own history, NEVO, Open Food Facts)
// and AI photo analysis (internal/llm).
package food

import (
	"net/http"
	"time"

	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/platform"
	"gorm.io/gorm"
)

// DB is food's database handle, set by Routes.
var DB *gorm.DB

var (
	respondJSON  = platform.JSON
	respondError = platform.Error
)

type sessionUser struct{ ID uint }

// GetCurrentUser returns the session user. Food never reads the users table.
func GetCurrentUser(r *http.Request) sessionUser {
	return sessionUser{ID: auth.UserID(r)}
}

// Routes registers food's API on the server.
func Routes(s *platform.Server, db *gorm.DB) {
	DB = db
	m := s.Mux

	m.HandleFunc("GET /api/nutrition", GetNutritionLogs)
	m.HandleFunc("POST /api/nutrition", LogNutrition)
	m.HandleFunc("PUT /api/nutrition/{id}", UpdateNutritionLog)
	m.HandleFunc("DELETE /api/nutrition/{id}", DeleteNutritionLog)
	m.HandleFunc("POST /api/nutrition/analyze", AnalyzeNutrition)
	m.HandleFunc("GET /api/nutrition/search", SearchFood)
	m.HandleFunc("GET /api/nutrition/barcode", GetFoodByBarcode)

	m.HandleFunc("GET /api/meals", GetMeals)
	m.HandleFunc("POST /api/meals", CreateMeal)
	m.HandleFunc("PUT /api/meals/{id}", UpdateMeal)
	m.HandleFunc("DELETE /api/meals/{id}", DeleteMeal)

	m.HandleFunc("GET /api/water", GetWaterLogs)
	m.HandleFunc("POST /api/water", LogWater)
	m.HandleFunc("DELETE /api/water/{id}", DeleteWaterLog)

	m.HandleFunc("GET /api/summary/today", GetDailySummary)
}

type summaryItem struct {
	Meal     string `json:"meal"`
	Name     string `json:"name"`
	Calories int    `json:"calories"`
}

// GetDailySummary returns the totals for one day (default today). Core's AI coach
// uses it for context.
func GetDailySummary(w http.ResponseWriter, r *http.Request) {
	date := r.URL.Query().Get("date")
	if _, err := time.Parse("2006-01-02", date); err != nil {
		date = time.Now().Format("2006-01-02")
	}
	var logs []NutritionLog
	DB.Where("user_id = ? AND DATE(timestamp) = ?", GetCurrentUser(r).ID, date).Order("timestamp asc").Find(&logs)

	out := struct {
		Date     string        `json:"date"`
		Calories int           `json:"calories"`
		Protein  float64       `json:"protein"`
		Carbs    float64       `json:"carbs"`
		Fat      float64       `json:"fat"`
		Items    []summaryItem `json:"items"`
	}{Date: date, Items: []summaryItem{}}
	for _, l := range logs {
		out.Calories += l.Calories
		out.Protein += l.Protein
		out.Carbs += l.Carbs
		out.Fat += l.Fat
		meal := l.Meal
		if meal == "" {
			meal = "snack"
		}
		out.Items = append(out.Items, summaryItem{Meal: meal, Name: l.Name, Calories: l.Calories})
	}
	respondJSON(w, http.StatusOK, out)
}
