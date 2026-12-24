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
	// Tomorrow is Friday 18 Dec, so the start moves to Monday 21 Dec.
	if got := w.Start.Format("2006-01-02"); got != "2026-12-21" {
		t.Errorf("start = %s, want next Monday 2026-12-21", got)
	}
	if got := w.FirstMonth.Format("2006-01-02"); got != "2026-12-21" {
		t.Errorf("week 1 Monday = %s, want 2026-12-21", got)
	}
	// 2026-12-21 .. week of 2027-02-08 (event Sunday 14 Feb) = 8 weeks.
	if w.Weeks != 8 {
		t.Errorf("weeks = %d, want 8", w.Weeks)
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

func TestValidateEventInputWeekStart(t *testing.T) {
	// 2027-03-14 (Sunday) is far enough away for every case below.
	for _, tc := range []struct {
		name      string
		today     time.Time
		startDate string
		wantStart string
		wantFirst string
		wantErr   bool
	}{
		{"start Tuesday not moved", time.Date(2026, 12, 14, 12, 0, 0, 0, time.UTC), "", "2026-12-15", "2026-12-14", false},
		{"start Thursday not moved", time.Date(2026, 12, 16, 12, 0, 0, 0, time.UTC), "", "2026-12-17", "2026-12-14", false},
		{"Friday start moves to Monday", testToday, "", "2026-12-21", "2026-12-21", false},
		{"Saturday start moves to Monday", time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC), "", "2026-12-21", "2026-12-21", false},
		{"explicit Saturday start moves to Monday", testToday, "2026-12-26", "2026-12-28", "2026-12-28", false},
	} {
		in := eventInput{Name: "10 km", Date: "2027-03-14", Sport: "running", DistanceKM: 10}
		in.StartDate = tc.startDate
		w, err := validateEventInput(&in, tc.today)
		if tc.wantErr {
			if err == nil {
				t.Errorf("%s: expected an error", tc.name)
			}
			continue
		}
		if err != nil {
			t.Errorf("%s: %v", tc.name, err)
			continue
		}
		if got := w.Start.Format("2006-01-02"); got != tc.wantStart {
			t.Errorf("%s: start = %s, want %s", tc.name, got, tc.wantStart)
		}
		if got := w.FirstMonth.Format("2006-01-02"); got != tc.wantFirst {
			t.Errorf("%s: week 1 Monday = %s, want %s", tc.name, got, tc.wantFirst)
		}
	}
	// Moving the start pushes it closer to the event: today Thursday 2026-12-17,
	// event Sunday 2026-12-27. Start becomes Monday 2026-12-21, less than a week
	// before the event, so this must now be rejected.
	in := eventInput{Name: "10 km", Date: "2026-12-27", Sport: "running", DistanceKM: 10}
	if _, err := validateEventInput(&in, testToday); err == nil {
		t.Error("moved start less than a week before the event: expected an error")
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
	w, err := validateEventInput(&in, testToday) // start Mon 21 Dec, week 1 = 21 Dec, event Sun 10 Jan = week 3
	if err != nil {
		t.Fatal(err)
	}
	if w.Weeks != 3 {
		t.Fatalf("weeks = %d, want 3", w.Weeks)
	}
	text := "```json\n" + `{"weeks":[
	 {"week":0,"focus":"basis","sessions":[
	   {"day":"tue","sport":"running","title":"Te vroeg","duration_min":30,"intensity":"easy"}]},
	 {"week":1,"focus":"basis","sessions":[
	   {"day":"sat","sport":"running","title":"Duurloop","duration_min":50,"distance_km":8.04,"intensity":"easy"},
	   {"day":"mon","sport":"running","title":"Geen beschikbare dag","duration_min":30},
	   {"day":"sun","sport":"rest","title":"Rust"}]},
	 {"week":2,"focus":"opbouw","sessions":[
	   {"day":"thursday","sport":"cycling","title":"Herstelrit","duration_min":60,"distance_km":25,"intensity":"easy"},
	   {"day":"sat","sport":"strength","title":"Kracht","duration_min":30,"distance_km":5,"intensity":"bogus"},
	   {"day":"sun","sport":"running","title":"Intervallen","duration_min":55,"distance_km":10,"intensity":"race"}]},
	 {"week":3,"focus":"taper","sessions":[
	   {"day":"tue","sport":"running","title":"Kort","duration_min":30,"intensity":"easy"},
	   {"day":"sun","sport":"running","title":"Op de wedstrijddag","duration_min":45}]},
	 {"week":9,"focus":"bestaat niet","sessions":[{"day":"tue","sport":"running","duration_min":30}]}
	]}` + "\n```"
	p, err := expandPlan(text, in, w)
	if err != nil {
		t.Fatalf("expandPlan: %v", err)
	}
	if len(p.Weeks) != 3 {
		t.Fatalf("weeks = %d, want 3", len(p.Weeks))
	}
	got := map[string]planRequest{}
	n := 0
	for _, wk := range p.Weeks {
		for _, s := range wk.Sessions {
			got[s.Date+" "+s.Title] = s
			n++
		}
	}
	// Kept: Duurloop (Sat 26 Dec), Herstelrit (Thu 31 Dec), Kracht (Sat 2 Jan),
	// Intervallen (Sun 3 Jan), Kort (Tue 5 Jan), plus the event on Sun 10 Jan.
	// Dropped: week 0 (Te vroeg), Monday, rest, the session on the event day, week 9.
	if n != 6 {
		t.Fatalf("sessions = %d, want 6: %v", n, got)
	}
	if s, ok := got["2026-12-26 Duurloop"]; !ok || s.DistanceKM != 8 {
		t.Errorf("Duurloop missing or distance not rounded: %+v", s)
	}
	if s, ok := got["2027-01-02 Kracht"]; !ok || s.DistanceKM != 0 || s.Intensity != "" {
		t.Errorf("strength should lose distance and bogus intensity: %+v", s)
	}
	if s, ok := got["2027-01-03 Intervallen"]; !ok || s.Intensity != "hard" {
		t.Errorf("race intensity before the event should become hard: %+v", s)
	}
	race, ok := got["2027-01-10 10 km Gent"]
	if !ok || race.Intensity != "race" || race.DistanceKM != 10 || race.Notes != "onder 50 min" {
		t.Errorf("event session wrong or missing: %+v", race)
	}
	if p.Weeks[2].Sessions[len(p.Weeks[2].Sessions)-1].Date != "2027-01-10" {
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
	_, user := buildPlanPrompt(in, w, "primary sport both, 80 kg", "")
	for _, want := range []string{"Gran Fondo", "150.0 km", "2027-03-07", "wed, sat, sun", "in English", "uitrijden", "80 kg", `"weeks"`, `"rep_seconds":480`} {
		if !strings.Contains(user, want) {
			t.Errorf("prompt misses %q", want)
		}
	}
}

func TestMultisportEvent(t *testing.T) {
	in := eventInput{Name: "Duatlon Herentals", Date: "2027-04-18", Sport: "multisport", DistanceKM: 30,
		Goal: "5 km lopen, 20 km fietsen, 5 km lopen", AvailableDays: []string{"tue", "thu", "sat", "sun"}}
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatalf("multisport should be valid: %v", err)
	}
	_, user := buildPlanPrompt(in, w, "", "")
	for _, want := range []string{"multisport event combining running and cycling", "brick", "5 km lopen, 20 km fietsen"} {
		if !strings.Contains(user, want) {
			t.Errorf("prompt misses %q", want)
		}
	}
	if !strings.Contains(user, `"running|cycling|multisport|strength|mobility"`) || !strings.Contains(user, "2-3x the bike leg") {
		t.Error("multisport prompt should allow multisport bricks and size sessions to the legs")
	}
	// A brick on Saturday of week 1 (Sat 26 Dec) is one multisport session and keeps its distance.
	text := `{"weeks":[{"week":1,"focus":"basis","sessions":[
	  {"day":"sat","sport":"multisport","title":"Brick","duration_min":75,"distance_km":27.5,"intensity":"moderate","notes":"25 km fietsen, dan 2,5 km lopen"}]}]}`
	p, err := expandPlan(text, in, w)
	if err != nil {
		t.Fatal(err)
	}
	s := p.Weeks[0].Sessions
	if len(s) != 1 || s[0].Sport != "multisport" || s[0].Date != "2026-12-26" || s[0].DistanceKM != 27.5 {
		t.Errorf("brick not kept as one multisport session on 26 Dec: %+v", s)
	}
	// For a running event the AI may not plan multisport sessions.
	run := eventInput{Name: "10 km", Date: "2027-04-18", Sport: "running", AvailableDays: []string{"tue", "thu", "sat", "sun"}}
	rw, err := validateEventInput(&run, testToday)
	if err != nil {
		t.Fatal(err)
	}
	if _, u := buildPlanPrompt(run, rw, "", ""); strings.Contains(u, "multisport") {
		t.Error("running prompt should not offer multisport")
	}
	// Its only session is multisport, so nothing usable is left.
	if _, err := expandPlan(text, run, rw); err == nil {
		t.Error("multisport session should be dropped from a running plan")
	}
	last := p.Weeks[len(p.Weeks)-1].Sessions
	race := last[len(last)-1]
	if race.Sport != "multisport" || race.Intensity != "race" || race.Date != "2027-04-18" || race.DistanceKM != 30 {
		t.Errorf("race session wrong: %+v", race)
	}
	if msg := validatePlanRequest(race); msg != "" {
		t.Errorf("multisport race session invalid: %s", msg)
	}
	if k := estimateKcal("multisport", "race", 90, 80); k != 1440 {
		t.Errorf("multisport race kcal = %d, want 1440", k)
	}
	bad := eventInput{Name: "Triatlon", Date: "2027-04-18", Sport: "swimming"}
	if _, err := validateEventInput(&bad, testToday); err == nil {
		t.Error("swimming should be refused")
	}
}

func TestHockeySeasonSport(t *testing.T) {
	if !isSavedSport("hockey") || !isSavedSport("running") || isSavedSport("choice") || isSavedSport("") {
		t.Fatal("saved plans: running, cycling, multisport and hockey")
	}
	// The AI does not make hockey plans.
	in := eventInput{Name: "Seizoen", Date: "2027-04-30", Sport: "hockey"}
	if _, err := validateEventInput(&in, time.Date(2026, 12, 24, 0, 0, 0, 0, time.UTC)); err == nil {
		t.Fatal("AI plan for hockey accepted")
	}
	if k := estimateKcal("hockey", "hard", 60, 75); k != 675 {
		t.Fatalf("kcal %d", k)
	}
	if estimateKcal("choice", "", 60, 75) != 0 {
		t.Fatal("an undecided session has no kcal")
	}
}
