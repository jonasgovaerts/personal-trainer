package coach

// AI training plans for an upcoming event (a run or a ride). The LLM proposes
// a periodised plan as JSON (weeks with sessions on weekdays); this file turns
// it into dated PlannedSessions, drops anything invalid, and always puts the
// event itself on the event date. Generating is a preview: nothing is stored
// until the user (or the MCP caller) saves the plan.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/user/personal-trainer/internal/llm"
	"gorm.io/gorm"
)

const (
	maxPlanWeeks      = 20  // longer lead times plan only the last 20 weeks
	maxEventDaysAhead = 365 // events further out are refused
	maxPlanSessions   = 400 // per saved plan (a season of 7 sessions a week for a year)
	planGenTimeout    = 6 * time.Minute
)

var weekdays = []string{"mon", "tue", "wed", "thu", "fri", "sat", "sun"}

// eventSports are the event types: a run, a ride, or a run + bike event (duathlon).
var eventSports = []string{"running", "cycling", "multisport"}

// llmSports are the session sports the AI may use: multisport (bricks) only
// for a multisport event.
func llmSports(eventSport string) []string {
	if eventSport == "multisport" {
		return []string{"running", "cycling", "multisport", "strength", "mobility"}
	}
	return []string{"running", "cycling", "strength", "mobility"}
}

// isSavedSport: what a saved plan may be for. A hockey season is a weekly schedule made in the app, not by the AI.
func isSavedSport(s string) bool { return s == "hockey" || isEventSport(s) }

func isEventSport(s string) bool {
	for _, e := range eventSports {
		if e == s {
			return true
		}
	}
	return false
}

// weekdayIndex maps "mon".."sun" (and full English names) to 0..6.
func weekdayIndex(s string) (int, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	if len(s) > 3 {
		s = s[:3]
	}
	for i, d := range weekdays {
		if d == s {
			return i, true
		}
	}
	return 0, false
}

// mondayOf returns the Monday of t's week (dates only, UTC).
func mondayOf(t time.Time) time.Time {
	d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
	return d.AddDate(0, 0, -((int(d.Weekday()) + 6) % 7))
}

// eventInput is what the user tells us about the event and their training.
type eventInput struct {
	Name            string   `json:"name"`
	Date            string   `json:"date"` // YYYY-MM-DD
	Sport           string   `json:"sport"`
	DistanceKM      float64  `json:"distance_km"`
	Goal            string   `json:"goal"`              // e.g. "finish", "under 50 min"
	CurrentVolume   string   `json:"current_volume"`    // free text, e.g. "3 runs, 25 km a week"
	SessionsPerWeek int      `json:"sessions_per_week"` // 2..10, default 4
	AvailableDays   []string `json:"available_days"`    // "mon".."sun"; empty = every day
	StartDate       string   `json:"start_date"`        // optional, default tomorrow
	Language        string   `json:"language"`          // "nl" or "en" for titles and notes, default nl
}

// planWindow is the resolved period a plan covers.
type planWindow struct {
	Start      time.Time // first day sessions may be planned
	Event      time.Time
	FirstMonth time.Time // Monday of week 1
	Weeks      int
	Days       map[int]bool // allowed weekdays (0 = Monday)
}

// validateEventInput checks the input and resolves the plan window. today is
// passed in so tests are deterministic.
func validateEventInput(in *eventInput, today time.Time) (planWindow, error) {
	var w planWindow
	in.Name = strings.TrimSpace(in.Name)
	in.Goal = strings.TrimSpace(in.Goal)
	in.CurrentVolume = strings.TrimSpace(in.CurrentVolume)
	if in.Name == "" || len(in.Name) > 100 {
		return w, errors.New("Event name is required (max 100 characters)")
	}
	if !isEventSport(in.Sport) {
		return w, errors.New("Sport must be running, cycling or multisport")
	}
	if in.DistanceKM < 0 || in.DistanceKM > 1000 {
		return w, errors.New("Distance must be between 0 and 1000 km")
	}
	if len(in.Goal) > 200 || len(in.CurrentVolume) > 300 {
		return w, errors.New("Goal or current volume is too long")
	}
	if in.SessionsPerWeek == 0 {
		in.SessionsPerWeek = 4
	}
	if in.SessionsPerWeek < 2 || in.SessionsPerWeek > 10 {
		return w, errors.New("Sessions per week must be between 2 and 10")
	}
	if in.Language != "en" {
		in.Language = "nl"
	}
	today = time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	ev, err := time.Parse("2006-01-02", in.Date)
	if err != nil {
		return w, errors.New("Event date is required (YYYY-MM-DD)")
	}
	start := today.AddDate(0, 0, 1)
	if in.StartDate != "" {
		if start, err = time.Parse("2006-01-02", in.StartDate); err != nil {
			return w, errors.New("Start date must be YYYY-MM-DD")
		}
		if start.Before(today) {
			return w, errors.New("Start date cannot be in the past")
		}
	}
	// A start on Friday, Saturday or Sunday would leave week 1 with 1-3 usable
	// days; the AI plans Monday-Saturday sessions there and expandPlan drops
	// them, so week 1 would be empty. Start on the next Monday instead.
	if wd := start.Weekday(); wd == time.Friday || wd == time.Saturday || wd == time.Sunday {
		start = start.AddDate(0, 0, 7-((int(wd)+6)%7))
	}
	if ev.Sub(start) < 7*24*time.Hour {
		return w, errors.New("The event must be at least a week after the plan starts")
	}
	if ev.Sub(today) > maxEventDaysAhead*24*time.Hour {
		return w, errors.New("The event must be within a year")
	}
	w.Days = map[int]bool{}
	for _, d := range in.AvailableDays {
		i, ok := weekdayIndex(d)
		if !ok {
			return w, fmt.Errorf("Unknown day %q (use mon..sun)", d)
		}
		w.Days[i] = true
	}
	if len(w.Days) == 0 {
		for i := range weekdays {
			w.Days[i] = true
		}
	}
	if len(w.Days) < 2 {
		return w, errors.New("Pick at least two available days")
	}
	evMonday := mondayOf(ev)
	first := mondayOf(start)
	weeks := int(evMonday.Sub(first).Hours()/(24*7)) + 1
	if weeks > maxPlanWeeks {
		first = evMonday.AddDate(0, 0, -7*(maxPlanWeeks-1))
		start = first
		weeks = maxPlanWeeks
	}
	w.Start, w.Event, w.FirstMonth, w.Weeks = start, ev, first, weeks
	return w, nil
}

// buildPlanPrompt writes the instructions for the LLM.
func buildPlanPrompt(in eventInput, w planWindow, profile, training string) (system, user string) {
	lang := "Dutch"
	if in.Language == "en" {
		lang = "English"
	}
	system = "You are an experienced running and cycling coach. You write safe, periodised training plans " +
		"(base, build, peak, taper) for amateur endurance athletes. You answer with one JSON object only."

	var days []string
	for i, d := range weekdays {
		if w.Days[i] {
			days = append(days, d)
		}
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Make a %d-week training plan for this event.\n\n", w.Weeks)
	sportText := in.Sport
	if in.Sport == "multisport" {
		sportText = "multisport event combining running and cycling (e.g. a duathlon)"
	}
	fmt.Fprintf(&b, "Event: %s, %s", in.Name, sportText)
	if in.DistanceKM > 0 {
		fmt.Fprintf(&b, ", %.1f km", in.DistanceKM)
	}
	fmt.Fprintf(&b, ", on %s (%s). It falls in week %d.\n", w.Event.Format("2006-01-02"), weekdays[(int(w.Event.Weekday())+6)%7], w.Weeks)
	if in.Goal != "" {
		fmt.Fprintf(&b, "Goal: %s\n", in.Goal)
	}
	if in.CurrentVolume != "" {
		fmt.Fprintf(&b, "Current training: %s\n", in.CurrentVolume)
	}
	if profile != "" {
		fmt.Fprintf(&b, "Athlete: %s\n", profile)
	}
	b.WriteString(training)
	fmt.Fprintf(&b, "Sessions per week: about %d. Available days: %s (never plan on other days).\n", in.SessionsPerWeek, strings.Join(days, ", "))
	fmt.Fprintf(&b, "Week 1 starts on %s; in week 1 only plan from %s onwards.\n",
		w.FirstMonth.Format("2006-01-02"), weekdays[(int(w.Start.Weekday())+6)%7])
	b.WriteString(`
Rules:
- Build volume gradually (at most about 10% more per week) with an easier week every 3-4 weeks.
- Taper in the last 1-2 weeks. Do not plan anything on or after the event day: the event itself is added automatically.
- Mix intensities: mostly easy, one or two quality sessions (intervals, tempo, hills) per week, one long session.
- The other sport and strength/mobility are allowed as support sessions (e.g. one easy ride for a runner, one strength session).
- Give every running or cycling session a duration in minutes, and a distance in km when it makes sense.
- Give every running session a "run" object with its exact steps; the athlete's watch follows it:
  easy or long run: {"kind":"easy|long","kilometers":8}
  one tempo block: {"kind":"tempo","tempo_minutes":20,"warmup_minutes":10,"cooldown_minutes":10}
  repeats by distance: {"kind":"intervals","reps":6,"rep_meters":800,"recovery_seconds":120,"rep_pace":"interval","warmup_minutes":15,"cooldown_minutes":10}
  repeats by time: {"kind":"intervals","reps":3,"rep_seconds":480,"recovery_seconds":120,"rep_pace":"tempo","warmup_minutes":15,"cooldown_minutes":10}
  Title and notes must describe the same steps. Do not put paces in "run": they come from the pace zones.
`)
	if in.Sport == "multisport" {
		b.WriteString("- This is a multisport event: train running AND cycling every week, in proportion to the legs of the event (see goal). " +
			"Size the sessions to the legs: the long ride at most about 2-3x the bike leg, the long run at most about 1.5-2x the longest run leg.\n" +
			"- From the build phase on, add a brick workout most weeks: ONE session with sport \"multisport\" (a ride directly followed by a run); " +
			"distance_km = ride + run, and the notes say how far to ride and run.\n")
	}
	fmt.Fprintf(&b, "- Write title (max 60 characters) and notes (max 200 characters, what to do and why) in %s.\n", lang)
	b.WriteString(`
JSON format:
{"weeks":[{"week":1,"focus":"short description of the week","sessions":[
  {"day":"tue","sport":"` + strings.Join(llmSports(in.Sport), "|") + `","title":"...","duration_min":45,"distance_km":8,"intensity":"easy|moderate|hard","notes":"...","run":{"kind":"easy","kilometers":8}}
]}]}
Return all weeks from 1 to ` + strconv.Itoa(w.Weeks) + `.`)
	return system, b.String()
}

// llmPlan is the JSON the LLM returns.
type llmPlan struct {
	Weeks []struct {
		Week     int    `json:"week"`
		Focus    string `json:"focus"`
		Sessions []struct {
			Day         string   `json:"day"`
			Sport       string   `json:"sport"`
			Title       string   `json:"title"`
			DurationMin float64  `json:"duration_min"`
			DistanceKM  float64  `json:"distance_km"`
			Intensity   string   `json:"intensity"`
			Notes       string   `json:"notes"`
			Run         *runSpec `json:"run"`
		} `json:"sessions"`
	} `json:"weeks"`
}

// planWeek is one week of a generated plan, as returned to the client.
type planWeek struct {
	Week     int           `json:"week"`
	Monday   string        `json:"monday"`
	Focus    string        `json:"focus"`
	Sessions []planRequest `json:"sessions"`
}

// planPreview is the generated plan before it is saved.
type planPreview struct {
	Event    eventInput `json:"event"`
	Start    string     `json:"start_date"`
	Weeks    []planWeek `json:"weeks"`
	Warnings []string   `json:"warnings"`
}

func clip(s string, n int) string {
	s = strings.TrimSpace(s)
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

// expandPlan turns the LLM's JSON into dated, validated sessions and adds the
// event itself on the event date.
func expandPlan(text string, in eventInput, w planWindow) (planPreview, error) {
	out := planPreview{Event: in, Start: w.Start.Format("2006-01-02"), Weeks: []planWeek{}, Warnings: []string{}}
	var p llmPlan
	if err := json.Unmarshal([]byte(llm.StripCodeFence(text)), &p); err != nil {
		return out, fmt.Errorf("the AI answer was not valid JSON: %w", err)
	}
	if len(p.Weeks) == 0 {
		return out, errors.New("the AI answer contained no weeks")
	}
	weeks := map[int]*planWeek{}
	for i := 1; i <= w.Weeks; i++ {
		weeks[i] = &planWeek{Week: i, Monday: w.FirstMonth.AddDate(0, 0, 7*(i-1)).Format("2006-01-02"), Sessions: []planRequest{}}
	}
	perDay := map[string]int{}
	skipped := 0
	total := 0
	for _, wk := range p.Weeks {
		pw, ok := weeks[wk.Week]
		if !ok {
			skipped += len(wk.Sessions)
			continue
		}
		pw.Focus = clip(wk.Focus, 120)
		for _, s := range wk.Sessions {
			di, ok := weekdayIndex(s.Day)
			sport := strings.ToLower(strings.TrimSpace(s.Sport))
			if !ok || sport == "rest" || !w.Days[di] {
				skipped++
				continue
			}
			date := w.FirstMonth.AddDate(0, 0, 7*(wk.Week-1)+di)
			if date.Before(w.Start) || !date.Before(w.Event) {
				skipped++
				continue
			}
			key := date.Format("2006-01-02")
			if perDay[key] >= 2 || total >= maxPlanSessions-1 {
				skipped++
				continue
			}
			intensity := strings.ToLower(strings.TrimSpace(s.Intensity))
			if intensity == "race" {
				intensity = "hard"
			}
			req := planRequest{
				Date:        key,
				Sport:       sport,
				Title:       clip(s.Title, 100),
				DurationMin: int(s.DurationMin + 0.5),
				DistanceKM:  float64(int(s.DistanceKM*10+0.5)) / 10,
				Intensity:   intensity,
				Notes:       clip(s.Notes, 500),
			}
			if req.Sport == "multisport" && in.Sport != "multisport" {
				skipped++
				continue
			}
			if req.Sport != "running" && req.Sport != "cycling" && req.Sport != "multisport" {
				req.DistanceKM = 0
			}
			if !planIntensities[req.Intensity] {
				req.Intensity = ""
			}
			if sport == "running" {
				req.Run = s.Run.tidy(req.DistanceKM)
			}
			if validatePlanRequest(req) != "" {
				skipped++
				continue
			}
			perDay[key]++
			total++
			pw.Sessions = append(pw.Sessions, req)
		}
	}
	// The event itself, always on the event date in the last week.
	race := planRequest{Date: w.Event.Format("2006-01-02"), Sport: in.Sport, Title: clip(in.Name, 100),
		DistanceKM: in.DistanceKM, Intensity: "race", Notes: clip(in.Goal, 500)}
	weeks[w.Weeks].Sessions = append(weeks[w.Weeks].Sessions, race)
	total++

	for i := 1; i <= w.Weeks; i++ {
		pw := weeks[i]
		sortByDate(pw.Sessions)
		out.Weeks = append(out.Weeks, *pw)
	}
	if total <= 1 {
		return out, errors.New("the AI answer contained no usable sessions")
	}
	if skipped > 0 {
		out.Warnings = append(out.Warnings, fmt.Sprintf("%d proposed sessions were left out (wrong day, outside the plan period or invalid).", skipped))
	}
	return out, nil
}

func sortByDate(s []planRequest) {
	for i := 1; i < len(s); i++ {
		for j := i; j > 0 && s[j].Date < s[j-1].Date; j-- {
			s[j], s[j-1] = s[j-1], s[j]
		}
	}
}

// athleteProfile is a one-line description from core's users table, if readable.
func athleteProfile(userID uint) string {
	var u mcpUser
	if DB == nil || DB.Where("id = ?", userID).First(&u).Error != nil {
		return ""
	}
	parts := []string{}
	if u.PrimarySport != "" {
		parts = append(parts, "primary sport "+u.PrimarySport)
	}
	if u.Gender != "" {
		parts = append(parts, u.Gender)
	}
	if u.BirthDate != "" {
		if b, err := time.Parse("2006-01-02", u.BirthDate); err == nil {
			parts = append(parts, fmt.Sprintf("%d years", int(time.Since(b).Hours()/24/365.25)))
		}
	}
	if u.CurrentWeight > 0 {
		parts = append(parts, fmt.Sprintf("%.0f kg", u.CurrentWeight))
	}
	return strings.Join(parts, ", ")
}

// generateEventPlan asks the LLM for a plan and expands it.
func generateEventPlan(ctx context.Context, userID uint, in eventInput) (planPreview, error) {
	w, err := validateEventInput(&in, time.Now())
	if err != nil {
		return planPreview{}, errBadInput{err}
	}
	if !llm.Configured() {
		return planPreview{}, errors.New("AI is not configured (LLM_BASE_URL)")
	}
	now := time.Now()
	ts := summarize(loadActivities(userID, now.AddDate(0, 0, -182)), now)
	training := ts.promptText() + ts.volumeText(in.Sport, in.SessionsPerWeek)
	system, user := buildPlanPrompt(in, w, athleteProfile(userID), training)
	text, err := llm.Complete(ctx, llm.Request{System: system, Parts: []llm.Part{llm.Text(user)}, JSON: true,
		ReasoningEffort: planReasoning(), Timeout: planGenTimeout})
	if err != nil {
		return planPreview{}, fmt.Errorf("AI request failed: %w", err)
	}
	out, err := expandPlan(text, in, w)
	sizeRuns(&out, ts.PaceZones)
	return out, err
}

// planReasoning is the reasoning effort for plan generation. Default "none":
// with thinking on, qwen4 took over 4 minutes for a 13-week plan against 45 s
// without, and the plan was only slightly better. LLM_PLAN_REASONING overrides it
// ("low", "medium", "high"; empty string = model default).
func planReasoning() string {
	if v, ok := os.LookupEnv("LLM_PLAN_REASONING"); ok {
		return v
	}
	return "none"
}

// errBadInput marks validation errors (HTTP 400 instead of 502).
type errBadInput struct{ error }

// saveEventPlan stores the event and its sessions in one transaction.
func saveEventPlan(userID uint, in eventInput, sessions []planRequest) (TrainingEvent, int, error) {
	ev, err := time.Parse("2006-01-02", in.Date)
	if err != nil {
		return TrainingEvent{}, 0, errBadInput{errors.New("Event date is required (YYYY-MM-DD)")}
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 100 || !isSavedSport(in.Sport) || len(in.Goal) > 200 {
		return TrainingEvent{}, 0, errBadInput{errors.New("Event needs a name (max 100), sport running, cycling, multisport or hockey, goal max 200")}
	}
	if len(sessions) == 0 || len(sessions) > maxPlanSessions {
		return TrainingEvent{}, 0, errBadInput{fmt.Errorf("A plan needs 1 to %d sessions", maxPlanSessions)}
	}
	for i, s := range sessions {
		if msg := validatePlanRequest(s); msg != "" {
			return TrainingEvent{}, 0, errBadInput{fmt.Errorf("session %d: %s", i+1, msg)}
		}
		if s.Date > in.Date {
			return TrainingEvent{}, 0, errBadInput{fmt.Errorf("session %d is after the event", i+1)}
		}
	}
	event := TrainingEvent{UserID: userID, Name: in.Name, Date: ev, Sport: in.Sport, DistanceKM: in.DistanceKM, Goal: strings.TrimSpace(in.Goal)}
	err = DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&event).Error; err != nil {
			return err
		}
		rows := make([]PlannedSession, 0, len(sessions))
		for _, s := range sessions {
			d, _ := time.Parse("2006-01-02", s.Date)
			rows = append(rows, PlannedSession{UserID: userID, Date: d, Sport: s.Sport, Title: s.Title,
				DurationMin: s.DurationMin, DistanceKM: s.DistanceKM, Intensity: s.Intensity, Notes: s.Notes, RoutineID: s.RoutineID, Run: s.Run, EventID: &event.ID})
		}
		return tx.Create(&rows).Error
	})
	if err != nil {
		return TrainingEvent{}, 0, err
	}
	return event, len(sessions), nil
}

// eventSummary is an event with progress counts.
type eventSummary struct {
	TrainingEvent
	SessionsTotal int `json:"sessions_total"`
	SessionsDone  int `json:"sessions_done"`
	DaysToGo      int `json:"days_to_go"`
}

func listEvents(userID uint, from time.Time) []eventSummary {
	var events []TrainingEvent
	DB.Where("user_id = ? AND date >= ?", userID, from.Format("2006-01-02")).Order("date asc").Limit(20).Find(&events)
	today := time.Now()
	today = time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	out := make([]eventSummary, 0, len(events))
	for _, e := range events {
		s := eventSummary{TrainingEvent: e, DaysToGo: int(e.Date.Sub(today).Hours() / 24)}
		var total, done int64
		DB.Model(&PlannedSession{}).Where("event_id = ?", e.ID).Count(&total)
		DB.Model(&PlannedSession{}).Where("event_id = ? AND completed = ?", e.ID, true).Count(&done)
		s.SessionsTotal, s.SessionsDone = int(total), int(done)
		out = append(out, s)
	}
	return out
}

// --- HTTP handlers ---

// GetEvents lists upcoming events (and those of the last 30 days).
func GetEvents(w http.ResponseWriter, r *http.Request) {
	respondJSON(w, http.StatusOK, listEvents(GetCurrentUser(r).ID, time.Now().AddDate(0, 0, -30)))
}

// PreviewEventPlan generates a plan with the AI without saving it.
func PreviewEventPlan(w http.ResponseWriter, r *http.Request) {
	var in eventInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	preview, err := generateEventPlan(r.Context(), GetCurrentUser(r).ID, in)
	if err != nil {
		var bad errBadInput
		if errors.As(err, &bad) {
			respondError(w, http.StatusBadRequest, bad.Error())
			return
		}
		respondError(w, http.StatusBadGateway, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, preview)
}

// CreateEvent saves an event with the (previewed, possibly edited) sessions.
func CreateEvent(w http.ResponseWriter, r *http.Request) {
	var req struct {
		eventInput
		Sessions []planRequest `json:"sessions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondError(w, http.StatusBadRequest, "Invalid request payload")
		return
	}
	event, n, err := saveEventPlan(GetCurrentUser(r).ID, req.eventInput, req.Sessions)
	if err != nil {
		var bad errBadInput
		if errors.As(err, &bad) {
			respondError(w, http.StatusBadRequest, bad.Error())
			return
		}
		respondError(w, http.StatusInternalServerError, "Failed to save the plan")
		return
	}
	respondJSON(w, http.StatusCreated, map[string]interface{}{"event": event, "sessions": n})
}

// DeleteEvent removes an event and its not-yet-completed sessions. Completed
// sessions stay as history (unlinked).
func DeleteEvent(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Invalid event ID")
		return
	}
	userID := GetCurrentUser(r).ID
	var e TrainingEvent
	if DB.Where("id = ? AND user_id = ?", id, userID).First(&e).Error != nil {
		respondError(w, http.StatusNotFound, "Event not found")
		return
	}
	var removed int64
	err = DB.Transaction(func(tx *gorm.DB) error {
		res := tx.Where("event_id = ? AND user_id = ? AND completed = ?", e.ID, userID, false).Delete(&PlannedSession{})
		if res.Error != nil {
			return res.Error
		}
		removed = res.RowsAffected
		if err := tx.Model(&PlannedSession{}).Where("event_id = ? AND user_id = ?", e.ID, userID).Update("event_id", nil).Error; err != nil {
			return err
		}
		return tx.Delete(&e).Error
	})
	if err != nil {
		respondError(w, http.StatusInternalServerError, "Failed to delete the event")
		return
	}
	respondJSON(w, http.StatusOK, map[string]interface{}{"message": "Event deleted", "sessions_removed": removed})
}
