// Package coach is the training service: equipment, the exercise library (hockey
// set + 1,324 library exercises + custom), routines, workout sessions and history.
package coach

import (
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/platform"
	"gorm.io/gorm"
)

// DB is coach's database handle, set by Routes.
var DB *gorm.DB

var (
	respondJSON  = platform.JSON
	respondError = platform.Error
)

type sessionUser struct{ ID uint }

// GetCurrentUser returns the session user. Coach never reads the users table.
func GetCurrentUser(r *http.Request) sessionUser {
	return sessionUser{ID: auth.UserID(r)}
}

// Routes registers coach's API on the server.
func Routes(s *platform.Server, db *gorm.DB) {
	DB = db
	m := s.Mux

	m.HandleFunc("GET /api/equipment", GetEquipment)
	m.HandleFunc("GET /api/equipment/mine", GetMyEquipment)
	m.HandleFunc("PUT /api/equipment/mine", UpdateMyEquipment)

	m.HandleFunc("GET /api/exercises", GetExercises)
	m.HandleFunc("GET /api/exercises/{id}", GetExercise)
	m.HandleFunc("POST /api/exercises", CreateExercise)
	m.HandleFunc("PUT /api/exercises/{id}", UpdateExercise)
	m.HandleFunc("DELETE /api/exercises/{id}", DeleteExercise)

	m.HandleFunc("GET /api/routines", GetRoutines)
	m.HandleFunc("POST /api/routines", CreateRoutine)
	m.HandleFunc("PUT /api/routines/{id}", UpdateRoutine)
	m.HandleFunc("DELETE /api/routines/{id}", DeleteRoutine)

	m.HandleFunc("POST /api/workouts", CreateWorkout)
	m.HandleFunc("POST /api/workouts/{id}/log", LogWorkoutSet)
	m.HandleFunc("GET /api/workouts/history", GetWorkoutHistory)
	m.HandleFunc("PUT /api/workouts/{id}", UpdateWorkout)
	m.HandleFunc("DELETE /api/workouts/{id}", DeleteWorkout)

	m.HandleFunc("GET /api/summary/today", GetDailySummary)
}

// --- Equipment ---

// GetEquipment lists every equipment type.
func GetEquipment(w http.ResponseWriter, r *http.Request) {
	var equipment []Equipment
	DB.Order("id asc").Find(&equipment)
	respondJSON(w, http.StatusOK, equipment)
}

// myEquipmentIDs returns the user's equipment IDs, always including bodyweight.
func myEquipmentIDs(userID uint) map[uint]bool {
	var rows []UserEquipment
	DB.Where("user_id = ?", userID).Find(&rows)
	ids := map[uint]bool{}
	for _, row := range rows {
		ids[row.EquipmentID] = true
	}
	var bw Equipment
	if DB.Where("key = ?", "bodyweight").First(&bw).Error == nil {
		ids[bw.ID] = true
	}
	return ids
}

// GetMyEquipment returns the IDs of the gear the user owns (bodyweight included).
func GetMyEquipment(w http.ResponseWriter, r *http.Request) {
	ids := []uint{}
	for id := range myEquipmentIDs(GetCurrentUser(r).ID) {
		ids = append(ids, id)
	}
	respondJSON(w, http.StatusOK, map[string][]uint{"equipment_ids": ids})
}

// UpdateMyEquipment replaces the user's gear.
func UpdateMyEquipment(w http.ResponseWriter, r *http.Request) {
	var req struct {
		EquipmentIDs []uint `json:"equipment_ids"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	userID := GetCurrentUser(r).ID
	err := DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id = ?", userID).Delete(&UserEquipment{}).Error; err != nil {
			return err
		}
		if len(req.EquipmentIDs) == 0 {
			return nil
		}
		var valid []Equipment
		tx.Where("id IN ?", req.EquipmentIDs).Find(&valid)
		rows := make([]UserEquipment, 0, len(valid))
		for _, e := range valid {
			rows = append(rows, UserEquipment{UserID: userID, EquipmentID: e.ID})
		}
		if len(rows) == 0 {
			return nil
		}
		return tx.Create(&rows).Error
	})
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update equipment")
		return
	}
	GetMyEquipment(w, r)
}

// --- Exercises ---

// GetExercises lists global exercises plus the user's custom ones. By default the
// global ones are filtered to the user's gear (an exercise is available when the
// user owns any of its equipment; bodyweight is always owned). ?all=1 returns
// everything. Instruction steps are left out of the list; fetch one exercise for them.
func GetExercises(w http.ResponseWriter, r *http.Request) {
	userID := GetCurrentUser(r).ID
	all := r.URL.Query().Get("all") == "1"

	var exercises []Exercise
	DB.Omit("steps").Preload("Equipment").
		Where("user_id IS NULL OR user_id = ?", userID).
		Order("CASE source WHEN 'hockey' THEN 0 WHEN 'custom' THEN 1 ELSE 2 END, name asc").
		Find(&exercises)

	if all {
		respondJSON(w, http.StatusOK, exercises)
		return
	}

	owned := myEquipmentIDs(userID)
	out := make([]Exercise, 0, len(exercises))
	for _, ex := range exercises {
		if ex.UserID != nil || len(ex.Equipment) == 0 {
			out = append(out, ex)
			continue
		}
		for _, e := range ex.Equipment {
			if owned[e.ID] {
				out = append(out, ex)
				break
			}
		}
	}
	respondJSON(w, http.StatusOK, out)
}

// GetExercise returns one exercise with its instruction steps.
func GetExercise(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid exercise ID")
		return
	}
	var ex Exercise
	if err := DB.Preload("Equipment").
		Where("id = ? AND (user_id IS NULL OR user_id = ?)", id, GetCurrentUser(r).ID).
		First(&ex).Error; err != nil {
		respondError(w, http.StatusNotFound, "Exercise not found")
		return
	}
	respondJSON(w, http.StatusOK, ex)
}

type exerciseRequest struct {
	Name          string   `json:"name"`
	Description   string   `json:"description"`
	HockeyBenefit string   `json:"hockey_benefit"`
	BodyPart      string   `json:"body_part"`
	Target        string   `json:"target"`
	Steps         []string `json:"steps"`
	VideoURL      string   `json:"video_url"`
	ImageURL      string   `json:"image_url"`
	EquipmentIDs  []uint   `json:"equipment_ids"`
}

func (req exerciseRequest) apply(ex *Exercise) {
	ex.Name = req.Name
	ex.Description = req.Description
	ex.HockeyBenefit = req.HockeyBenefit
	ex.BodyPart = req.BodyPart
	ex.Target = req.Target
	ex.Steps = req.Steps
	ex.VideoURL = req.VideoURL
	ex.ImageURL = req.ImageURL
}

// CreateExercise creates a custom exercise owned by the current user.
func CreateExercise(w http.ResponseWriter, r *http.Request) {
	var req exerciseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		respondError(w, http.StatusBadRequest, "Exercise name is required")
		return
	}
	uid := GetCurrentUser(r).ID
	ex := Exercise{UserID: &uid, Source: SourceCustom}
	req.apply(&ex)
	if err := DB.Create(&ex).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to create exercise")
		return
	}
	assignEquipment(&ex, req.EquipmentIDs)
	DB.Preload("Equipment").First(&ex, ex.ID)
	respondJSON(w, http.StatusCreated, ex)
}

// UpdateExercise updates a custom exercise. Global exercises can't be edited.
func UpdateExercise(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid exercise ID")
		return
	}
	var ex Exercise
	if err := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).First(&ex).Error; err != nil {
		respondError(w, http.StatusNotFound, "Exercise not found")
		return
	}
	var req exerciseRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.Name == "" {
		respondError(w, http.StatusBadRequest, "Exercise name is required")
		return
	}
	req.apply(&ex)
	if err := DB.Omit("Equipment").Save(&ex).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update exercise")
		return
	}
	assignEquipment(&ex, req.EquipmentIDs)
	DB.Preload("Equipment").First(&ex, ex.ID)
	respondJSON(w, http.StatusOK, ex)
}

// DeleteExercise deletes a custom exercise and the user's routine entries using it.
func DeleteExercise(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid exercise ID")
		return
	}
	userID := GetCurrentUser(r).ID
	var ex Exercise
	if err := DB.Where("id = ? AND user_id = ?", id, userID).First(&ex).Error; err != nil {
		respondError(w, http.StatusNotFound, "Exercise not found")
		return
	}
	DB.Where("exercise_id = ? AND routine_id IN (?)", ex.ID,
		DB.Model(&WorkoutRoutine{}).Select("id").Where("user_id = ?", userID)).Delete(&RoutineExercise{})
	DB.Model(&ex).Association("Equipment").Clear()
	if err := DB.Delete(&ex).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete exercise")
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"message": "Exercise deleted"})
}

func assignEquipment(ex *Exercise, ids []uint) {
	if ids == nil {
		return
	}
	var equipment []Equipment
	if len(ids) > 0 {
		DB.Where("id IN ?", ids).Find(&equipment)
	}
	DB.Model(ex).Association("Equipment").Replace(equipment)
}

// --- Workouts ---

// CreateWorkout starts a session (or records an imported activity with calories).
func CreateWorkout(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Notes          string `json:"notes"`
		CaloriesBurned int    `json:"calories_burned"`
		Date           string `json:"date"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	workout := Workout{
		UserID:         GetCurrentUser(r).ID,
		Notes:          req.Notes,
		CaloriesBurned: req.CaloriesBurned,
		Date:           time.Now(),
	}
	if d, err := time.Parse("2006-01-02", req.Date); err == nil {
		workout.Date = d
	}
	if err := DB.Create(&workout).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to create session")
		return
	}
	respondJSON(w, http.StatusCreated, workout)
}

// LogWorkoutSet adds a logged set to one of the user's workouts.
func LogWorkoutSet(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid session ID")
		return
	}
	var workout Workout
	if err := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).First(&workout).Error; err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}
	var req WorkoutLog
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	req.ID = 0
	req.WorkoutID = workout.ID
	req.Completed = true
	req.Exercise = Exercise{}
	if err := DB.Omit("Exercise").Create(&req).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to log set")
		return
	}
	respondJSON(w, http.StatusCreated, req)
}

// GetWorkoutHistory lists the user's workouts, newest first (?days=N to limit).
func GetWorkoutHistory(w http.ResponseWriter, r *http.Request) {
	q := DB.Preload("Logs.Exercise", func(tx *gorm.DB) *gorm.DB { return tx.Omit("steps") }).
		Where("user_id = ?", GetCurrentUser(r).ID)
	if days, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && days > 0 {
		q = q.Where("date >= ?", time.Now().AddDate(0, 0, -days))
	}
	var workouts []Workout
	q.Order("date desc, id desc").Find(&workouts)
	respondJSON(w, http.StatusOK, workouts)
}

// UpdateWorkout updates notes/calories and replaces the logged sets.
func UpdateWorkout(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid session ID")
		return
	}
	var workout Workout
	if err := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).First(&workout).Error; err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}
	var req struct {
		Notes          string       `json:"notes"`
		CaloriesBurned int          `json:"calories_burned"`
		Logs           []WorkoutLog `json:"logs"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		workout.Notes = req.Notes
		workout.CaloriesBurned = req.CaloriesBurned
		if err := tx.Where("workout_id = ?", workout.ID).Delete(&WorkoutLog{}).Error; err != nil {
			return err
		}
		for i := range req.Logs {
			req.Logs[i].ID = 0
			req.Logs[i].WorkoutID = workout.ID
			req.Logs[i].Exercise = Exercise{}
		}
		if len(req.Logs) > 0 {
			if err := tx.Omit("Exercise").Create(&req.Logs).Error; err != nil {
				return err
			}
		}
		return tx.Omit("Logs").Save(&workout).Error
	})
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update session")
		return
	}
	DB.Preload("Logs.Exercise").First(&workout, workout.ID)
	respondJSON(w, http.StatusOK, workout)
}

// DeleteWorkout deletes one of the user's workouts and its sets.
func DeleteWorkout(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid session ID")
		return
	}
	var workout Workout
	if err := DB.Where("id = ? AND user_id = ?", id, GetCurrentUser(r).ID).First(&workout).Error; err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("workout_id = ?", workout.ID).Delete(&WorkoutLog{}).Error; err != nil {
			return err
		}
		return tx.Delete(&workout).Error
	})
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete session")
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"message": "Session deleted"})
}

// GetDailySummary returns one day's training (default today). Core's AI coach
// uses it for context.
func GetDailySummary(w http.ResponseWriter, r *http.Request) {
	date := r.URL.Query().Get("date")
	if _, err := time.Parse("2006-01-02", date); err != nil {
		date = time.Now().Format("2006-01-02")
	}
	var workouts []Workout
	DB.Preload("Logs.Exercise", func(tx *gorm.DB) *gorm.DB { return tx.Select("id", "name") }).
		Where("user_id = ? AND DATE(date) = ?", GetCurrentUser(r).ID, date).Find(&workouts)

	out := struct {
		Date           string   `json:"date"`
		CaloriesBurned int      `json:"calories_burned"`
		Workouts       []string `json:"workouts"`
	}{Date: date, Workouts: []string{}}
	for _, wo := range workouts {
		out.CaloriesBurned += wo.CaloriesBurned
		names := map[string]bool{}
		desc := wo.Notes
		for _, l := range wo.Logs {
			if !names[l.Exercise.Name] {
				names[l.Exercise.Name] = true
				if desc != "" {
					desc += ", "
				}
				desc += l.Exercise.Name
			}
		}
		if desc == "" {
			desc = "session"
		}
		out.Workouts = append(out.Workouts, desc)
	}
	respondJSON(w, http.StatusOK, out)
}
