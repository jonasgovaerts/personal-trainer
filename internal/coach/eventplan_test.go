package coach

import (
	"strings"
	"testing"
	"time"
)

// Thursday 2026-12-17 as "today" keeps the week maths deterministic.
var testToday = time.Date(2026, 12, 17, 15, 0, 0, 0, time.UTC)

func TestValidateEventInput(t *testing.T) {
	ok := func() eventInput {
		return eventInput{Name: "10 km Gent", Date: "2027-02-14", Sport: "running", DistanceKM: 10}
	}
	in := ok()
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatalf("valid input: %v", err)
	}
	if got := w.Start.Format("2006-01-02"); got != "2026-12-18" {
		t.Errorf("start = %s, want tomorrow 2026-12-18", got)
	}
	if got := w.FirstMonth.Format("2006-01-02"); got != "2026-12-14" {
		t.Errorf("week 1 Monday = %s, want 2026-12-14", got)
	}
	// 2026-12-14 .. week of 2027-02-08 (event Sunday 14 Feb) = 9 weeks.
	if w.Weeks != 9 {
		t.Errorf("weeks = %d, want 9", w.Weeks)
	}
	if in.SessionsPerWeek != 4 || in.Language != "nl" || len(w.Days) != 7 {
		t.Errorf("defaults not applied: %+v days=%d", in, len(w.Days))
	}

	bad := []struct {
		name string
		mod  func(*eventInput)
	}{
		{"no name", func(e *eventInput) { e.Name = " " }},
		{"bad sport", func(e *eventInput) { e.Sport = "hockey" }},
		{"bad date", func(e *eventInput) { e.Date = "14-02-2027" }},
		{"too soon", func(e *eventInput) { e.Date = "2026-12-22" }},
		{"too far", func(e *eventInput) { e.Date = "2028-01-10" }},
		{"bad day", func(e *eventInput) { e.AvailableDays = []string{"mon", "funday"} }},
		{"one day", func(e *eventInput) { e.AvailableDays = []string{"sat"} }},
		{"sessions", func(e *eventInput) { e.SessionsPerWeek = 11 }},
		{"start in past", func(e *eventInput) { e.StartDate = "2026-12-01" }},
	}
	for _, tc := range bad {
		in := ok()
		tc.mod(&in)
		if _, err := validateEventInput(&in, testToday); err == nil {
			t.Errorf("%s: expected an error", tc.name)
		}
	}
}

func TestValidateEventInputCapsWeeks(t *testing.T) {
	in := eventInput{Name: "Marathon", Date: "2027-10-10", Sport: "running"}
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatal(err)
	}
	if w.Weeks != maxPlanWeeks {
		t.Fatalf("weeks = %d, want cap %d", w.Weeks, maxPlanWeeks)
	}
	if w.Start != w.FirstMonth || w.FirstMonth.Weekday() != time.Monday {
		t.Errorf("capped plan should start on the Monday of week 1, got start %s first %s", w.Start, w.FirstMonth)
	}
	if got := mondayOf(w.Event).Sub(w.FirstMonth).Hours() / 24 / 7; int(got) != maxPlanWeeks-1 {
		t.Errorf("event week offset = %v, want %d", got, maxPlanWeeks-1)
	}
}

func TestExpandPlan(t *testing.T) {
	in := eventInput{Name: "10 km Gent", Date: "2027-01-10", Sport: "running", DistanceKM: 10, Goal: "onder 50 min",
		AvailableDays: []string{"tue", "thu", "sat", "sun"}}
	w, err := validateEventInput(&in, testToday) // start Fri 18 Dec, week 1 = 14 Dec, event Sun 10 Jan = week 4
	if err != nil {
		t.Fatal(err)
	}
	if w.Weeks != 4 {
		t.Fatalf("weeks = %d, want 4", w.Weeks)
	}
	text := "```json\n" + `{"weeks":[
	 {"week":1,"focus":"basis","sessions":[
	   {"day":"tue","sport":"running","title":"Te vroeg","duration_min":30,"intensity":"easy"},
	   {"day":"sat","sport":"running","title":"Duurloop","duration_min":50,"distance_km":8.04,"intensity":"easy"},
	   {"day":"mon","sport":"running","title":"Geen beschikbare dag","duration_min":30},
	   {"day":"sun","sport":"rest","title":"Rust"}]},
	 {"week":2,"focus":"opbouw","sessions":[
	   {"day":"thursday","sport":"cycling","title":"Herstelrit","duration_min":60,"distance_km":25,"intensity":"easy"},
	   {"day":"sat","sport":"strength","title":"Kracht","duration_min":30,"distance_km":5,"intensity":"bogus"},
	   {"day":"sun","sport":"running","title":"Intervallen","duration_min":55,"distance_km":10,"intensity":"race"}]},
	 {"week":4,"focus":"taper","sessions":[
	   {"day":"tue","sport":"running","title":"Kort","duration_min":30,"intensity":"easy"},
	   {"day":"sun","sport":"running","title":"Op de wedstrijddag","duration_min":45}]},
	 {"week":9,"focus":"bestaat niet","sessions":[{"day":"tue","sport":"running","duration_min":30}]}
	]}` + "\n```"
	p, err := expandPlan(text, in, w)
	if err != nil {
		t.Fatalf("expandPlan: %v", err)
	}
	if len(p.Weeks) != 4 {
		t.Fatalf("weeks = %d, want 4", len(p.Weeks))
	}
	got := map[string]planRequest{}
	n := 0
	for _, wk := range p.Weeks {
		for _, s := range wk.Sessions {
			got[s.Date+" "+s.Title] = s
			n++
		}
	}
	// Kept: Duurloop (Sat 19 Dec), Herstelrit (Thu 24 Dec), Kracht (Sat 26 Dec), Intervallen (Sun 27 Dec),
	// Kort (Tue 5 Jan), plus the event on Sun 10 Jan. Dropped: Tue 15 Dec (before start), Monday, rest,
	// the session on the event day, and week 9.
	if n != 6 {
		t.Fatalf("sessions = %d, want 6: %v", n, got)
	}
	if s, ok := got["2026-12-19 Duurloop"]; !ok || s.DistanceKM != 8 {
		t.Errorf("Duurloop missing or distance not rounded: %+v", s)
	}
	if s := got["2026-12-26 Kracht"]; s.DistanceKM != 0 || s.Intensity != "" {
		t.Errorf("strength should lose distance and bogus intensity: %+v", s)
	}
	if s := got["2026-12-27 Intervallen"]; s.Intensity != "hard" {
		t.Errorf("race intensity before the event should become hard: %+v", s)
	}
	race, ok := got["2027-01-10 10 km Gent"]
	if !ok || race.Intensity != "race" || race.DistanceKM != 10 || race.Notes != "onder 50 min" {
		t.Errorf("event session wrong or missing: %+v", race)
	}
	if p.Weeks[3].Sessions[len(p.Weeks[3].Sessions)-1].Date != "2027-01-10" {
		t.Errorf("event should be the last session of the last week")
	}
	if len(p.Warnings) != 1 || !strings.Contains(p.Warnings[0], "5 proposed") {
		t.Errorf("warnings = %v, want 5 left out", p.Warnings)
	}
	for _, wk := range p.Weeks {
		for _, s := range wk.Sessions {
			if msg := validatePlanRequest(s); msg != "" {
				t.Errorf("invalid session kept: %+v (%s)", s, msg)
			}
		}
	}
}

func TestExpandPlanErrors(t *testing.T) {
	in := eventInput{Name: "Rit", Date: "2027-01-10", Sport: "cycling"}
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatal(err)
	}
	for name, text := range map[string]string{
		"not json":    "Hier is je schema!",
		"no weeks":    `{"weeks":[]}`,
		"no sessions": `{"weeks":[{"week":1,"sessions":[{"day":"mon","sport":"rest"}]}]}`,
	} {
		if _, err := expandPlan(text, in, w); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestBuildPlanPrompt(t *testing.T) {
	in := eventInput{Name: "Gran Fondo", Date: "2027-03-07", Sport: "cycling", DistanceKM: 150, Goal: "uitrijden",
		AvailableDays: []string{"wed", "sat", "sun"}, Language: "en"}
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatal(err)
	}
	_, user := buildPlanPrompt(in, w, "primary sport both, 80 kg")
	for _, want := range []string{"Gran Fondo", "150.0 km", "2027-03-07", "wed, sat, sun", "in English", "uitrijden", "80 kg", `"weeks"`} {
		if !strings.Contains(user, want) {
			t.Errorf("prompt misses %q", want)
		}
	}
}
