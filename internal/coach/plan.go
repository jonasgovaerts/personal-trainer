package coach

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"
)

// Allowed plan values.
// multisport = a combined run + bike session (duathlon race, brick), mainly the
// race day of a multisport event.
var planSports = map[string]bool{"running": true, "cycling": true, "multisport": true, "strength": true, "mobility": true, "rest": true,
	"hockey": true, "choice": true} // choice: decided later (a game or a run in the weekend)
var planIntensities = map[string]bool{"easy": true, "moderate": true, "hard": true, "race": true}

// planRequest is the create/update payload for a planned session. Date stays a
// string ("2006-01-02") so a bad date is a 400, not a silent zero value.
type planRequest struct {
	Date        string  `json:"date"`
	Sport       string  `json:"sport"`
	Title       string  `json:"title"`
	DurationMin int     `json:"duration_min"`
	DistanceKM  float64 `json:"distance_km"`
	Intensity   string  `json:"intensity"`
	Notes       string  `json:"notes"`
	RoutineID   *uint   `json:"routine_id,omitempty"`
	Completed   *bool   `json:"completed,omitempty"`
	// Run is the run step by step (running sessions only).
	Run *runSpec `json:"run,omitempty"`
	// Ride is the ride step by step (cycling sessions only).
	Ride *rideSpec `json:"ride,omitempty"`
}

// validatePlanRequest checks a planned session's fields. It returns an
// empty string when the request is valid.
func validatePlanRequest(req planRequest) string {
	if _, err := time.Parse("2006-01-02", req.Date); err != nil {
		return "Date is required (YYYY-MM-DD)"
	}
	if !planSports[req.Sport] {
		return "Sport must be one of: running, cycling, strength, mobility, hockey, choice, rest"
	}
	if req.Intensity != "" && !planIntensities[req.Intensity] {
		return "Intensity must be one of: easy, moderate, hard, race"
	}
	if req.DurationMin < 0 || req.DurationMin > 1440 {
		return "Duration must be between 0 and 1440 minutes"
	}
	if req.DistanceKM < 0 || req.DistanceKM > 1000 {
		return "Distance must be between 0 and 1000 km"
	}
	if len(req.Title) > 100 {
		return "Title must be at most 100 characters"
	}
	if req.Run != nil {
		if req.Sport != "running" {
			return "Only a running session has a run"
		}
		if err := req.Run.check(); err != nil {
			return err.Error()
		}
	}
	if req.Ride != nil {
		if req.Sport != "cycling" {
			return "Only a cycling session has a ride"
		}
		if err := req.Ride.check(); err != nil {
			return err.Error()
		}
	}
	return ""
}

func planRange(r *http.Request) (time.Time, time.Time, string) {
	from := r.URL.Query().Get("from")
	fromGiven := from != ""
	if from == "" {
		from = time.Now().Format("2006-01-02")
	}
	to := r.URL.Query().Get("to")
	if to == "" {
		// Only "from" given: default to the start of the range, not today.
		anchor := time.Now()
		if fromGiven {
			if f, err := time.Parse("2006-01-02", from); err == nil {
				anchor = f
			}
		}
		to = anchor.AddDate(0, 0, 6).Format("2006-01-02")
	}
	f, err := time.Parse("2006-01-02", from)
	if err != nil {
		return time.Time{}, time.Time{}, "from must be YYYY-MM-DD"
	}
	t, err := time.Parse("2006-01-02", to)
	if err != nil {
		return time.Time{}, time.Time{}, "to must be YYYY-MM-DD"
	}
	if t.Before(f) {
		f, t = t, f
	}
	if days := int(t.Sub(f).Hours()/24) + 1; days > 92 {
		return time.Time{}, time.Time{}, "Range must be at most 92 days"
	}
	return f, t, ""
}

// GetPlan lists the user's planned sessions in [from, to] (default: this week).
func GetPlan(w http.ResponseWriter, r *http.Request) {
	from, to, msg := planRange(r)
	if msg != "" {
		respondError(w, http.StatusBadRequest, msg)
		return
	}
	var sessions []PlannedSession
	DB.Where("user_id = ? AND DATE(date) BETWEEN ? AND ?", GetCurrentUser(r).ID, from.Format("2006-01-02"), to.Format("2006-01-02")).
		Order("date asc, id asc").Find(&sessions)
	for i := range sessions {
		sessions[i].Ride = rideFor(sessions[i]) // what goes to Garmin, also without steps of its own
	}
	respondJSON(w, http.StatusOK, sessions)
}

// CreatePlanSession adds a planned session for the current user.
func CreatePlanSession(w http.ResponseWriter, r *http.Request) {
	var req planRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	if msg := validatePlanRequest(req); msg != "" {
		respondError(w, http.StatusBadRequest, msg)
		return
	}
	date, _ := time.Parse("2006-01-02", req.Date)
	completed := req.Completed != nil && *req.Completed
	s := PlannedSession{
		UserID:      GetCurrentUser(r).ID,
		Date:        date,
		Sport:       req.Sport,
		Title:       req.Title,
		DurationMin: req.DurationMin,
		DistanceKM:  req.DistanceKM,
		Intensity:   req.Intensity,
		Notes:       req.Notes,
		RoutineID:   req.RoutineID,
		Run:         req.Run,
		Ride:        req.Ride,
		Completed:   completed,
	}
	if err := DB.Create(&s).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to create session")
		return
	}
	respondJSON(w, http.StatusCreated, s)
}

// findPlanSession loads a planned session the user owns.
func findPlanSession(id int, userID uint) (PlannedSession, error) {
	var s PlannedSession
	if err := DB.Where("id = ? AND user_id = ?", id, userID).First(&s).Error; err != nil {
		return PlannedSession{}, err
	}
	return s, nil
}

// UpdatePlanSession updates a planned session.
func UpdatePlanSession(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid session ID")
		return
	}
	userID := GetCurrentUser(r).ID
	s, err := findPlanSession(id, userID)
	if err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}
	var req planRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	if msg := validatePlanRequest(req); msg != "" {
		respondError(w, http.StatusBadRequest, msg)
		return
	}
	date, _ := time.Parse("2006-01-02", req.Date)
	s.Run, s.Ride = runAfter(s, req), rideAfter(s, req)
	s.Date = date
	s.Sport = req.Sport
	s.Title = req.Title
	s.DurationMin = req.DurationMin
	s.DistanceKM = req.DistanceKM
	s.Intensity = req.Intensity
	s.Notes = req.Notes
	s.RoutineID = req.RoutineID
	wasCompleted := s.Completed
	if req.Completed != nil {
		s.Completed = *req.Completed
	}
	if err := DB.Save(&s).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to update session")
		return
	}
	noteCompleted(wasCompleted, s)
	respondJSON(w, http.StatusOK, s)
}

// DeletePlanSession deletes a planned session.
func DeletePlanSession(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid session ID")
		return
	}
	userID := GetCurrentUser(r).ID
	s, err := findPlanSession(id, userID)
	if err != nil {
		respondError(w, http.StatusNotFound, "Session not found")
		return
	}
	if err := DB.Delete(&s).Error; err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete session")
		return
	}
	respondJSON(w, http.StatusOK, map[string]string{"message": "Session deleted"})
}

// planLine renders one planned session for the daily summary, e.g.
// "running: Interval run, 50 min, 10.0 km, hard". Empty parts are skipped;
// a session with no parts renders as "running: session".
func planLine(s PlannedSession) string {
	parts := []string{}
	if title := strings.TrimSpace(s.Title); title != "" {
		parts = append(parts, title)
	}
	if s.DurationMin > 0 {
		parts = append(parts, strconv.Itoa(s.DurationMin)+" min")
	}
	if s.DistanceKM > 0 {
		parts = append(parts, strconv.FormatFloat(s.DistanceKM, 'f', 1, 64)+" km")
	}
	if s.Intensity != "" {
		parts = append(parts, s.Intensity)
	}
	line := strings.Join(parts, ", ")
	if line == "" {
		line = strings.TrimSpace("session")
	}
	return s.Sport + ": " + line
}

// GetDailySummary returns one day's training (default today). Core's AI coach
// uses it for context.
func GetDailySummary(w http.ResponseWriter, r *http.Request) {
	date := r.URL.Query().Get("date")
	if _, err := time.Parse("2006-01-02", date); err != nil {
		date = time.Now().Format("2006-01-02")
	}
	userID := GetCurrentUser(r).ID
	var workouts []Workout
	DB.Preload("Logs.Exercise", func(tx *gorm.DB) *gorm.DB { return tx.Select("id", "name") }).
		Where("user_id = ? AND DATE(date) = ?", userID, date).Find(&workouts)
	var planned []PlannedSession
	DB.Where("user_id = ? AND DATE(date) = ?", userID, date).Order("id asc").Find(&planned)

	out := struct {
		Date           string   `json:"date"`
		CaloriesBurned int      `json:"calories_burned"`
		Workouts       []string `json:"workouts"`
		Planned        []string `json:"planned"`
	}{Date: date, Workouts: []string{}, Planned: []string{}}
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
	for _, p := range planned {
		out.Planned = append(out.Planned, planLine(p))
	}
	respondJSON(w, http.StatusOK, out)
}
