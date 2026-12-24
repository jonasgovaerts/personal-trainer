// MCP (Model Context Protocol) server for the coach service.
//
// It exposes the coach's data (planned sessions) plus read-only views of
// core's users table and food's nutrition_logs over MCP "Streamable HTTP",
// stateless, JSON responses only. The intended client is the Hermes agent
// through the LiteLLM MCP gateway. See README "MCP server".
package coach

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/user/personal-trainer/internal/platform"
)

const (
	mcpDefaultVersion = "2025-06-18"
	mcpAltVersion     = "2025-03-26"
)

// mcpTools are the four tools the server offers.
var mcpTools = []struct {
	name        string
	description string
	inputSchema map[string]interface{}
}{
	{
		name:        "get_daily_brief",
		description: "Daily overview for one date: profile, goals, food eaten, planned training, completed activities, and a calorie budget suggestion.",
		inputSchema: map[string]interface{}{
			"type": "object",
			"properties": map[string]interface{}{
				"date": map[string]interface{}{"type": "string", "description": "YYYY-MM-DD, default today"},
			},
		},
	},
	{
		name:        "get_planned_sessions",
		description: "Planned training sessions in a date range (default: today to +6 days, max 92 days), each with an estimated calorie cost.",
		inputSchema: map[string]interface{}{
			"type": "object",
			"properties": map[string]interface{}{
				"from": map[string]interface{}{"type": "string", "description": "YYYY-MM-DD start date, default today"},
				"to":   map[string]interface{}{"type": "string", "description": "YYYY-MM-DD end date, default today+6"},
			},
		},
	},
	{
		name:        "add_planned_session",
		description: "Add a planned training session (running, cycling, strength, mobility, hockey, choice or rest) for a date. choice means it is decided later, e.g. a game or a run.",
		inputSchema: map[string]interface{}{
			"type":     "object",
			"required": []string{"date", "sport"},
			"properties": map[string]interface{}{
				"date":         map[string]interface{}{"type": "string", "description": "YYYY-MM-DD"},
				"sport":        map[string]interface{}{"type": "string", "enum": []string{"running", "cycling", "multisport", "strength", "mobility", "hockey", "choice", "rest"}},
				"title":        map[string]interface{}{"type": "string"},
				"duration_min": map[string]interface{}{"type": "number"},
				"distance_km":  map[string]interface{}{"type": "number"},
				"intensity":    map[string]interface{}{"type": "string", "enum": []string{"easy", "moderate", "hard", "race"}},
				"notes":        map[string]interface{}{"type": "string"},
			},
		},
	},
	{
		name: "generate_event_plan",
		description: "Generate a multi-week running or cycling training plan towards an event (race or ride) with AI. " +
			"Without save=true it only returns the proposal; with save=true it stores the event and its sessions. " +
			"Generating takes one to a few minutes.",
		inputSchema: map[string]interface{}{
			"type":     "object",
			"required": []string{"event_name", "event_date", "sport"},
			"properties": map[string]interface{}{
				"event_name":        map[string]interface{}{"type": "string"},
				"event_date":        map[string]interface{}{"type": "string", "description": "YYYY-MM-DD, at least a week ahead"},
				"sport":             map[string]interface{}{"type": "string", "enum": eventSports, "description": "multisport = run + bike event, e.g. a duathlon; put the legs in goal"},
				"distance_km":       map[string]interface{}{"type": "number"},
				"goal":              map[string]interface{}{"type": "string", "description": "e.g. finish, under 50 minutes"},
				"current_volume":    map[string]interface{}{"type": "string", "description": "current training, e.g. 3 runs and 25 km a week"},
				"sessions_per_week": map[string]interface{}{"type": "number", "description": "2-10, default 4"},
				"available_days":    map[string]interface{}{"type": "array", "items": map[string]interface{}{"type": "string", "enum": weekdays}},
				"save":              map[string]interface{}{"type": "boolean", "description": "store the plan (default false: preview only)"},
			},
		},
	},
	{
		name:        "complete_planned_session",
		description: "Mark a planned session as completed or not completed.",
		inputSchema: map[string]interface{}{
			"type":     "object",
			"required": []string{"id", "completed"},
			"properties": map[string]interface{}{
				"id":        map[string]interface{}{"type": "number"},
				"completed": map[string]interface{}{"type": "boolean"},
			},
		},
	},
}

// mcpHandler serves POST /mcp. Other methods on /mcp get a 405.
func mcpHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	token := os.Getenv("MCP_TOKEN")
	if token == "" {
		http.NotFound(w, r)
		return
	}
	authHeader := r.Header.Get("Authorization")
	provided := ""
	if len(authHeader) > len("Bearer ") && authHeader[:len("Bearer ")] == "Bearer " {
		provided = authHeader[len("Bearer "):]
	}
	if subtle.ConstantTimeCompare([]byte(provided), []byte(token)) != 1 {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(map[string]string{"error": "invalid or missing bearer token"})
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeJSONRPC(w, http.StatusOK, nil, map[string]interface{}{"error": map[string]interface{}{"code": -32700, "message": "Parse error"}})
		return
	}
	resp, status := mcpDispatch(body)
	if resp == nil {
		w.WriteHeader(status)
		return
	}
	writeJSONRPC(w, status, resp["id"], resp)
}

// mcpDispatch runs one JSON-RPC request body through the MCP dispatcher. It
// returns the response (nil for notifications, which get 202) and the HTTP
// status. Pure Go plus the DB package variable; no request context, so it is
// testable without httptest.
func mcpDispatch(body []byte) (map[string]interface{}, int) {
	var msg struct {
		JSONRPC string          `json:"jsonrpc"`
		ID      json.RawMessage `json:"id"`
		Method  string          `json:"method"`
		Params  json.RawMessage `json:"params"`
	}
	if err := json.Unmarshal(body, &msg); err != nil {
		return map[string]interface{}{"id": nil, "error": map[string]interface{}{"code": -32700, "message": "Parse error"}}, http.StatusOK
	}
	if msg.ID == nil {
		return nil, http.StatusAccepted
	}
	// Echo the request id back unchanged; it may be a number or a string.
	id := json.RawMessage("null")
	if msg.ID != nil {
		id = msg.ID
	}
	switch msg.Method {
	case "initialize":
		return map[string]interface{}{"id": id, "result": mcpInitializeResult(msg.Params)}, http.StatusOK
	case "ping":
		return map[string]interface{}{"id": id, "result": map[string]interface{}{}}, http.StatusOK
	case "tools/list":
		tools := make([]map[string]interface{}, 0, len(mcpTools))
		for _, t := range mcpTools {
			tools = append(tools, map[string]interface{}{"name": t.name, "description": t.description, "inputSchema": t.inputSchema})
		}
		return map[string]interface{}{"id": id, "result": map[string]interface{}{"tools": tools}}, http.StatusOK
	case "tools/call":
		var call struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		}
		if err := json.Unmarshal(msg.Params, &call); err != nil {
			return map[string]interface{}{"id": id, "error": map[string]interface{}{"code": -32602, "message": "Invalid params"}}, http.StatusOK
		}
		out, err := mcpCallTool(call.Name, call.Arguments)
		if err != nil {
			return map[string]interface{}{"id": id, "result": map[string]interface{}{
				"content": []map[string]interface{}{{"type": "text", "text": err.Error()}},
				"isError": true,
			}}, http.StatusOK
		}
		return map[string]interface{}{"id": id, "result": map[string]interface{}{
			"content": []map[string]interface{}{{"type": "text", "text": out}},
			"isError": false,
		}}, http.StatusOK
	default:
		return map[string]interface{}{"id": id, "error": map[string]interface{}{"code": -32601, "message": "Method not found"}}, http.StatusOK
	}
}

func mcpInitializeResult(params json.RawMessage) map[string]interface{} {
	version := mcpDefaultVersion
	var p struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	if json.Unmarshal(params, &p) == nil && (p.ProtocolVersion == mcpDefaultVersion || p.ProtocolVersion == mcpAltVersion) {
		version = p.ProtocolVersion
	}
	return map[string]interface{}{
		"protocolVersion": version,
		"capabilities":    map[string]interface{}{"tools": map[string]interface{}{}},
		"serverInfo":      map[string]interface{}{"name": "personal-coach", "version": "1.0.0"},
		"instructions":    "Personal coach for a runner and cyclist: daily calorie budget and planned training.",
	}
}

func writeJSONRPC(w http.ResponseWriter, status int, id interface{}, body map[string]interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	envelope := map[string]interface{}{"jsonrpc": "2.0", "id": id}
	for k, v := range body {
		envelope[k] = v
	}
	json.NewEncoder(w).Encode(envelope)
}

// mcpCallTool runs one tool for the MCP user. It returns the JSON string of
// the tool output or an error to surface as isError.
func mcpCallTool(name string, argsRaw json.RawMessage) (string, error) {
	args := map[string]interface{}{}
	if len(argsRaw) > 0 {
		if err := json.Unmarshal(argsRaw, &args); err != nil {
			return "", fmt.Errorf("arguments must be a JSON object: %v", err)
		}
	}
	switch name {
	case "get_daily_brief", "get_planned_sessions", "add_planned_session", "complete_planned_session", "generate_event_plan":
	default:
		return "", fmt.Errorf("unknown tool %q", name)
	}
	user, err := mcpResolveUser()
	if err != nil {
		return "", err
	}
	weight := user.CurrentWeight
	switch name {
	case "get_daily_brief":
		return mcpDailyBrief(args, user, weight)
	case "get_planned_sessions":
		return mcpPlannedSessions(args, user, weight)
	case "add_planned_session":
		return mcpAddSession(args, user, weight)
	case "complete_planned_session":
		return mcpCompleteSession(args, user)
	case "generate_event_plan":
		return mcpGenerateEventPlan(args, user)
	}
	return "", fmt.Errorf("unknown tool %q", name)
}

func mcpResolveUser() (mcpUser, error) {
	name := os.Getenv("MCP_USERNAME")
	var u mcpUser
	if name != "" {
		if err := DB.Where("username = ?", name).First(&u).Error; err != nil {
			return mcpUser{}, fmt.Errorf("user %q not found", name)
		}
		return u, nil
	}
	var users []mcpUser
	if err := DB.Find(&users).Error; err != nil {
		return mcpUser{}, fmt.Errorf("cannot read users table: %v", err)
	}
	if len(users) != 1 {
		return mcpUser{}, fmt.Errorf("set MCP_USERNAME (found %d user rows)", len(users))
	}
	return users[0], nil
}

func mcpArgString(args map[string]interface{}, key, def string) string {
	if v, ok := args[key].(string); ok && v != "" {
		return v
	}
	return def
}

func mcpArgInt(args map[string]interface{}, key string, def int) int {
	if v, ok := args[key].(float64); ok {
		return int(v)
	}
	return def
}

func mcpArgFloat(args map[string]interface{}, key string) float64 {
	if v, ok := args[key].(float64); ok {
		return v
	}
	return 0
}

func mcpArgBool(args map[string]interface{}, key string, def bool) bool {
	if v, ok := args[key].(bool); ok {
		return v
	}
	return def
}

func mcpArgID(args map[string]interface{}, key string) (int, error) {
	if v, ok := args[key].(float64); ok {
		return int(v), nil
	}
	return 0, fmt.Errorf("argument %q is required (number)", key)
}

func mcpDateArg(args map[string]interface{}, key string, def time.Time) (time.Time, error) {
	s, _ := args[key].(string)
	if s == "" {
		return def, nil
	}
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return time.Time{}, fmt.Errorf("argument %q must be YYYY-MM-DD", key)
	}
	return t, nil
}

func mcpJSON(v interface{}) (string, error) {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func mcpPlanOuts(sessions []PlannedSession, weightKG float64) []PlannedSession {
	for i := range sessions {
		sessions[i].EstimatedKcal = estimateKcal(sessions[i].Sport, sessions[i].Intensity, sessions[i].DurationMin, weightKG)
	}
	return sessions
}

func mcpDailyBrief(args map[string]interface{}, user mcpUser, weight float64) (string, error) {
	today := time.Now()
	date, err := mcpDateArg(args, "date", today)
	if err != nil {
		return "", err
	}
	dateStr := date.Format("2006-01-02")

	type eatenItem struct {
		Meal     string `json:"meal"`
		Name     string `json:"name"`
		Calories int    `json:"calories"`
	}
	type eatenOut struct {
		Calories    int         `json:"calories"`
		ProteinG    float64     `json:"protein_g"`
		CarbsG      float64     `json:"carbs_g"`
		FatG        float64     `json:"fat_g"`
		Items       []eatenItem `json:"items"`
		Unavailable bool        `json:"unavailable"`
	}
	eaten := eatenOut{Items: []eatenItem{}}

	if DB != nil {
		var logs []mcpNutritionLog
		if err := DB.Where("user_id = ? AND DATE(timestamp) = ?", user.ID, dateStr).Order("timestamp asc").Find(&logs).Error; err == nil {
			for _, l := range logs {
				eaten.Calories += l.Calories
				eaten.ProteinG += l.Protein
				eaten.CarbsG += l.Carbs
				eaten.FatG += l.Fat
				eaten.Items = append(eaten.Items, eatenItem{l.Meal, l.Name, l.Calories})
			}
		} else {
			eaten.Unavailable = true
		}
	} else {
		eaten.Unavailable = true
	}

	var planned []PlannedSession
	if DB != nil {
		DB.Where("user_id = ? AND DATE(date) = ?", user.ID, dateStr).Order("date asc, id asc").Find(&planned)
	}
	planOuts := mcpPlanOuts(planned, weight)

	type doneActivity struct {
		Name        string  `json:"name"`
		DurationMin int     `json:"duration_min"`
		ActiveKcal  float64 `json:"active_kcal"`
		DistanceKM  float64 `json:"distance_km"`
		AvgHR       int     `json:"avg_hr"`
	}
	type doneOut struct {
		Activities  []doneActivity `json:"activities"`
		WorkoutKcal int            `json:"workout_kcal"`
		Unavailable bool           `json:"unavailable"`
	}
	done := doneOut{Activities: []doneActivity{}}

	if DB != nil {
		var acts []mcpHealthActivity
		if err := DB.Where("user_id = ? AND DATE(start) = ?", user.ID, dateStr).Order("start asc").Find(&acts).Error; err == nil {
			for _, a := range acts {
				done.Activities = append(done.Activities, doneActivity{a.Name, a.DurationSec / 60, a.ActiveEnergyKcal, a.DistanceKM, a.AvgHeartRate})
			}
		} else {
			done.Unavailable = true
		}
		var workouts []Workout
		DB.Where("user_id = ? AND DATE(date) = ?", user.ID, dateStr).Find(&workouts)
		for _, wo := range workouts {
			done.WorkoutKcal += wo.CaloriesBurned
		}
	} else {
		done.Unavailable = true
	}

	var plannedKcal int
	for _, p := range planned {
		if !p.Completed {
			plannedKcal += p.EstimatedKcal
		}
	}
	activeDone := done.WorkoutKcal
	for _, a := range done.Activities {
		activeDone += int(a.ActiveKcal)
	}
	suggested := user.GoalCalories + plannedKcal + activeDone
	remaining := suggested - eaten.Calories

	out := map[string]interface{}{
		"date": dateStr,
		"profile": map[string]interface{}{
			"name":              user.Name,
			"primary_sport":     user.PrimarySport,
			"current_weight_kg": user.CurrentWeight,
			"target_weight_kg":  user.TargetWeight,
		},
		"goals": map[string]interface{}{
			"calories":  user.GoalCalories,
			"protein_g": user.GoalProtein,
			"carbs_g":   user.GoalCarbs,
			"fat_g":     user.GoalFat,
			"water_ml":  user.GoalWaterML,
		},
		"eaten":              eaten,
		"planned":            planOuts,
		"upcoming_events":    mcpUpcomingEvents(user.ID),
		"running_pace_zones": mcpPaceZones(user.ID),
		"done":               done,
		"advice_inputs": map[string]interface{}{
			"planned_training_kcal": plannedKcal + activeDone,
			"suggested_calories":    suggested,
			"remaining_calories":    remaining,
		},
	}
	return mcpJSON(out)
}

func mcpPlannedSessions(args map[string]interface{}, user mcpUser, weight float64) (string, error) {
	now := time.Now()
	from, err := mcpDateArg(args, "from", now)
	if err != nil {
		return "", err
	}
	// Only "from" given: the default "to" is the start of the range, not today.
	to, err := mcpDateArg(args, "to", from.AddDate(0, 0, 6))
	if err != nil {
		return "", err
	}
	if to.Before(from) {
		from, to = to, from
	}
	if int(to.Sub(from).Hours()/24)+1 > 92 {
		return "", fmt.Errorf("range must be at most 92 days")
	}
	if DB == nil {
		return "", fmt.Errorf("database unavailable")
	}
	var sessions []PlannedSession
	DB.Where("user_id = ? AND DATE(date) BETWEEN ? AND ?", user.ID, from.Format("2006-01-02"), to.Format("2006-01-02")).
		Order("date asc, id asc").Find(&sessions)
	return mcpJSON(mcpPlanOuts(sessions, weight))
}

func mcpAddSession(args map[string]interface{}, user mcpUser, weight float64) (string, error) {
	if DB == nil {
		return "", fmt.Errorf("database unavailable")
	}
	req := planRequest{
		Date:        mcpArgString(args, "date", ""),
		Sport:       mcpArgString(args, "sport", ""),
		Title:       mcpArgString(args, "title", ""),
		DurationMin: mcpArgInt(args, "duration_min", 0),
		DistanceKM:  mcpArgFloat(args, "distance_km"),
		Intensity:   mcpArgString(args, "intensity", ""),
		Notes:       mcpArgString(args, "notes", ""),
	}
	if msg := validatePlanRequest(req); msg != "" {
		return "", fmt.Errorf("%s", msg)
	}
	date, _ := time.Parse("2006-01-02", req.Date)
	s := PlannedSession{
		UserID:      user.ID,
		Date:        date,
		Sport:       req.Sport,
		Title:       req.Title,
		DurationMin: req.DurationMin,
		DistanceKM:  req.DistanceKM,
		Intensity:   req.Intensity,
		Notes:       req.Notes,
	}
	if err := DB.Create(&s).Error; err != nil {
		return "", fmt.Errorf("failed to create session: %v", err)
	}
	s.EstimatedKcal = estimateKcal(s.Sport, s.Intensity, s.DurationMin, weight)
	return mcpJSON(s)
}

func mcpCompleteSession(args map[string]interface{}, user mcpUser) (string, error) {
	if DB == nil {
		return "", fmt.Errorf("database unavailable")
	}
	id, err := mcpArgID(args, "id")
	if err != nil {
		return "", err
	}
	completed := mcpArgBool(args, "completed", true)
	s, err := findPlanSession(id, user.ID)
	if err != nil {
		return "", fmt.Errorf("session not found")
	}
	wasCompleted := s.Completed
	s.Completed = completed
	if err := DB.Save(&s).Error; err != nil {
		return "", fmt.Errorf("failed to update session: %v", err)
	}
	noteCompleted(wasCompleted, s)
	return mcpJSON(s)
}

// RegisterMCPRoutes wires the MCP endpoint onto coach's mux. It must be called
// after Routes (so DB is set) and before the server starts. The /mcp path is
// added as a public prefix in cmd/coach/main.go so the session-cookie
// middleware doesn't reject it.
func RegisterMCPRoutes(s *platform.Server) {
	m := s.Mux
	m.HandleFunc("POST /mcp", mcpHandler)
	m.HandleFunc("GET /mcp", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	})
	m.HandleFunc("DELETE /mcp", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	})
}

// mcpUpcomingEvents lists the user's events from today on (empty when the table is missing).
func mcpUpcomingEvents(userID uint) []map[string]interface{} {
	out := []map[string]interface{}{}
	if DB == nil {
		return out
	}
	for _, e := range listEvents(userID, time.Now()) {
		out = append(out, map[string]interface{}{"id": e.ID, "name": e.Name, "date": e.Date.Format("2006-01-02"),
			"sport": e.Sport, "distance_km": e.DistanceKM, "goal": e.Goal, "days_to_go": e.DaysToGo,
			"sessions_total": e.SessionsTotal, "sessions_done": e.SessionsDone})
	}
	return out
}

func mcpGenerateEventPlan(args map[string]interface{}, user mcpUser) (string, error) {
	if DB == nil {
		return "", fmt.Errorf("database unavailable")
	}
	in := eventInput{
		Name:            mcpArgString(args, "event_name", ""),
		Date:            mcpArgString(args, "event_date", ""),
		Sport:           mcpArgString(args, "sport", ""),
		DistanceKM:      mcpArgFloat(args, "distance_km"),
		Goal:            mcpArgString(args, "goal", ""),
		CurrentVolume:   mcpArgString(args, "current_volume", ""),
		SessionsPerWeek: mcpArgInt(args, "sessions_per_week", 0),
		Language:        "nl",
	}
	if days, ok := args["available_days"].([]interface{}); ok {
		for _, d := range days {
			if s, ok := d.(string); ok {
				in.AvailableDays = append(in.AvailableDays, s)
			}
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), planGenTimeout)
	defer cancel()
	preview, err := generateEventPlan(ctx, user.ID, in)
	if err != nil {
		return "", err
	}
	// Compact text per week: the full JSON would flood the agent's context.
	weeks := make([]map[string]interface{}, 0, len(preview.Weeks))
	var all []planRequest
	for _, w := range preview.Weeks {
		lines := make([]string, 0, len(w.Sessions))
		for _, s := range w.Sessions {
			lines = append(lines, s.Date+" "+planLine(PlannedSession{Sport: s.Sport, Title: s.Title, DurationMin: s.DurationMin, DistanceKM: s.DistanceKM, Intensity: s.Intensity}))
			all = append(all, s)
		}
		weeks = append(weeks, map[string]interface{}{"week": w.Week, "monday": w.Monday, "focus": w.Focus, "sessions": lines})
	}
	out := map[string]interface{}{"event": preview.Event.Name, "event_date": preview.Event.Date, "start_date": preview.Start,
		"weeks": weeks, "warnings": preview.Warnings, "saved": false}
	if mcpArgBool(args, "save", false) {
		ev, n, err := saveEventPlan(user.ID, preview.Event, all)
		if err != nil {
			return "", fmt.Errorf("plan generated but not saved: %v", err)
		}
		out["saved"], out["event_id"], out["sessions_saved"] = true, ev.ID, n
	}
	return mcpJSON(out)
}

// mcpPaceZones gives the estimated running pace zones as short strings, e.g.
// "easy 5:24-5:57/km" (empty without recent outdoor runs).
func mcpPaceZones(userID uint) []string {
	now := time.Now()
	ts := summarize(loadActivities(userID, now.AddDate(0, 0, -182)), now)
	out := make([]string, 0, len(ts.PaceZones))
	for _, z := range ts.PaceZones {
		out = append(out, fmt.Sprintf("%s %s-%s", z.Name, strings.TrimSuffix(fmtPace(z.Fast), "/km"), fmtPace(z.Slow)))
	}
	return out
}
