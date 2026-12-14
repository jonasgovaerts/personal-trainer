package food

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// GetNutritionLogs fetches nutrition logs for a user
func GetNutritionLogs(w http.ResponseWriter, r *http.Request) {
	// Always the session user: the old user_id query parameter let any logged-in
	// user read someone else's log.
	userID := GetCurrentUser(r).ID

	daysStr := r.URL.Query().Get("days")
	days := 0
	if daysStr != "" {
		days, _ = strconv.Atoi(daysStr)
	}

	startDateParam := r.URL.Query().Get("start_date")
	endDateParam := r.URL.Query().Get("end_date")

	var logs []NutritionLog
	if startDateParam != "" && endDateParam != "" {
		DB.Where("user_id = ? AND DATE(timestamp) >= ? AND DATE(timestamp) <= ?", userID, startDateParam, endDateParam).Order("timestamp desc").Find(&logs)
	} else if days > 0 {
		startDate := time.Now().AddDate(0, 0, -days).Format("2006-01-02")
		DB.Where("user_id = ? AND DATE(timestamp) >= ?", userID, startDate).Order("timestamp desc").Find(&logs)
	} else {
		today := r.URL.Query().Get("date")
		if today == "" {
			today = time.Now().Format("2006-01-02")
		}
		DB.Where("user_id = ? AND DATE(timestamp) = ?", userID, today).Order("timestamp desc").Find(&logs)
	}

	respondJSON(w, http.StatusOK, logs)
}

// LogNutrition adds a nutrition log
func LogNutrition(w http.ResponseWriter, r *http.Request) {
	var req NutritionLog
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}

	req.UserID = GetCurrentUser(r).ID
	req.ID = 0

	if req.Timestamp.IsZero() {
		req.Timestamp = time.Now()
	}

	// Smart prediction of meal based on timestamp if not set or invalid
	req.Meal = strings.ToLower(strings.TrimSpace(req.Meal))
	if req.Meal != "breakfast" && req.Meal != "lunch" && req.Meal != "dinner" && req.Meal != "snack" {
		hour := req.Timestamp.Hour()
		if hour >= 5 && hour < 11 {
			req.Meal = "breakfast"
		} else if hour >= 11 && hour < 16 {
			req.Meal = "lunch"
		} else if hour >= 16 && hour < 18 {
			req.Meal = "snack"
		} else if hour >= 18 && hour < 22 {
			req.Meal = "dinner"
		} else {
			req.Meal = "snack"
		}
	}

	if err := DB.Create(&req).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to log nutrition")
		return
	}

	// A product logged by barcode becomes the user's own per-100 g cache entry.
	saveUserProduct(req)

	respondJSON(w, http.StatusCreated, req)
}

// DeleteNutritionLog deletes a specific nutrition log
func DeleteNutritionLog(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.Atoi(idStr)
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid log ID")
		return
	}

	res := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).Delete(&NutritionLog{})
	if res.Error != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete log")
		return
	}
	if res.RowsAffected == 0 {
		respondError(w, http.StatusNotFound, "Log not found")
		return
	}

	respondJSON(w, http.StatusOK, map[string]string{"message": "Log deleted successfully"})
}

// UpdateNutritionLog updates a specific nutrition log
func UpdateNutritionLog(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id, err := strconv.Atoi(idStr)
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid log ID")
		return
	}

	var log NutritionLog
	if err := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).First(&log).Error; err != nil {
		respondError(w, http.StatusNotFound, "Log not found")
		return
	}

	var req NutritionLog
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}

	// Update fields
	log.Name = req.Name
	log.Calories = req.Calories
	log.Protein = req.Protein
	log.Carbs = req.Carbs
	log.Fat = req.Fat
	log.Fiber = req.Fiber
	log.PortionGrams = req.PortionGrams
	if req.Type != "" {
		log.Type = req.Type
	}
	if req.Meal != "" {
		log.Meal = req.Meal
	}
	if !req.Timestamp.IsZero() {
		log.Timestamp = req.Timestamp
	}

	if err := DB.Save(&log).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update log")
		return
	}

	respondJSON(w, http.StatusOK, log)
}
