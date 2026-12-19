// Package core is the account service: login, profile and goals, body
// measurements, progress photos, Apple Health import and the AI coach chat.
package core

import (
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/platform"
	"gorm.io/gorm"
)

// DB is core's database handle, set by Routes.
var DB *gorm.DB

var (
	respondJSON  = platform.JSON
	respondError = platform.Error
)

// ProvisionUser finds or creates the local user for an OIDC identity.
func ProvisionUser(username, name string) (uint, error) {
	var user User
	err := DB.Where("username = ?", username).First(&user).Error
	if err == nil {
		return user.ID, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return 0, err
	}
	user = User{
		Username:     username,
		Name:         name,
		GoalCalories: 2500,
		GoalProtein:  150,
		GoalCarbs:    250,
		GoalFat:      80,
		GoalWaterML:  2500,
		PrimarySport: "both",
	}
	if err := DB.Create(&user).Error; err != nil {
		return 0, err
	}
	return user.ID, nil
}

// GetCurrentUser loads the logged-in user. RequireAuth guarantees a session.
func GetCurrentUser(r *http.Request) User {
	var user User
	DB.First(&user, auth.UserID(r))
	return user
}

// GetMe returns the current user's profile and goals.
func GetMe(w http.ResponseWriter, r *http.Request) {
	user := GetCurrentUser(r)
	if user.ID == 0 {
		respondError(w, http.StatusNotFound, "User not found")
		return
	}
	respondJSON(w, http.StatusOK, user)
}

// UpdateProfile updates the current user's metrics and calculated goals.
func UpdateProfile(w http.ResponseWriter, r *http.Request) {
	user := GetCurrentUser(r)
	if user.ID == 0 {
		respondError(w, http.StatusNotFound, "User not found")
		return
	}

	var req User
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}

	user.Name = req.Name
	user.Gender = req.Gender
	user.BirthDate = req.BirthDate
	user.Height = req.Height
	user.CurrentWeight = req.CurrentWeight
	user.TargetWeight = req.TargetWeight
	user.ActivityLevel = req.ActivityLevel
	user.GoalCalories = req.GoalCalories
	user.GoalProtein = req.GoalProtein
	user.GoalCarbs = req.GoalCarbs
	user.GoalFat = req.GoalFat
	if req.PrimarySport != "" {
		switch req.PrimarySport {
		case "running", "cycling", "both":
			user.PrimarySport = req.PrimarySport
		}
	}
	if req.GoalWaterML > 0 {
		user.GoalWaterML = req.GoalWaterML
	}
	if req.LastWeightUpdate.IsZero() {
		user.LastWeightUpdate = time.Now()
	} else {
		user.LastWeightUpdate = req.LastWeightUpdate
	}

	if err := DB.Save(&user).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to save profile")
		return
	}
	respondJSON(w, http.StatusOK, user)
}

// Routes registers core's API on the server.
func Routes(s *platform.Server, db *gorm.DB) {
	DB = db
	urls = s.URLs
	m := s.Mux

	m.HandleFunc("GET /auth/login", auth.HandleLogin)
	m.HandleFunc("GET /auth/callback", auth.HandleCallback)
	m.HandleFunc("GET /auth/logout", auth.HandleLogout)

	m.HandleFunc("GET /api/user/me", GetMe)
	m.HandleFunc("PUT /api/user/me/profile", UpdateProfile)

	m.HandleFunc("GET /api/measurements", GetBodyMeasurements)
	m.HandleFunc("POST /api/measurements", LogBodyMeasurement)
	m.HandleFunc("DELETE /api/measurements/{id}", DeleteBodyMeasurement)

	m.HandleFunc("GET /api/photos", GetProgressPhotos)
	m.HandleFunc("POST /api/photos", UploadProgressPhoto)
	m.HandleFunc("DELETE /api/photos/{id}", DeleteProgressPhoto)

	// Apple Health (via Health Auto Export). Ingest is API-key authed and public to RequireAuth.
	m.HandleFunc("POST /api/health/ingest", IngestHealth)
	m.HandleFunc("GET /api/health/activities", GetHealthActivities)
	m.HandleFunc("GET /api/health/metrics", GetHealthMetrics)
	m.HandleFunc("POST /api/health/key", GenerateHealthKey)

	m.HandleFunc("POST /api/ai/chat", ChatWithAI)
}
