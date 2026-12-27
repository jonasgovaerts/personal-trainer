package coach

import (
	"encoding/json"
	"strings"
	"testing"
)

func ptrTo(n int) *int { return &n }

func TestRunSpecTidy(t *testing.T) {
	if (*runSpec)(nil).tidy(5) != nil {
		t.Fatal("nothing stays nothing")
	}
	easy := (&runSpec{Kind: " Easy ", RepSeconds: ptrTo(60), WarmupMinutes: 10}).tidy(8.2)
	if easy == nil || easy.Kind != "easy" || easy.Kilometers != 8 || easy.RepSeconds != nil || easy.WarmupMinutes != 0 {
		t.Fatalf("easy: %+v", easy)
	}
	iv := (&runSpec{Kind: "intervals", Reps: 3, RepSeconds: ptrTo(480), RepPace: "tempo", WarmupMinutes: 15, CooldownMinutes: 10}).tidy(0)
	if iv == nil || iv.RecoverySeconds != 90 || *iv.RepSeconds != 480 || iv.RepPace != "tempo" || iv.RepMeters != 400 {
		t.Fatalf("by time: %+v", iv)
	}
	both := (&runSpec{Kind: "intervals", Reps: 6, RepMeters: 800, RepSeconds: ptrTo(200), RepPace: "interval"}).tidy(0)
	if both == nil || both.RepSeconds != nil || both.RepPace != "" {
		t.Fatalf("both: %+v", both)
	}
	for _, bad := range []runSpec{{Kind: "hills"}, {Kind: "easy"}, {Kind: "tempo"}, {Kind: "intervals", Reps: 90, RepMeters: 400},
		{Kind: "intervals", Reps: 5}, {Kind: "intervals", Reps: 5, RepMeters: 400, RepPace: "warp"}} {
		if got := bad.tidy(0); got != nil {
			t.Errorf("%+v became %+v", bad, got)
		}
	}
	if in := (&runSpec{Kind: "easy", Kilometers: 5, Indoor: true}).tidy(0); in == nil || !in.Indoor {
		t.Fatalf("treadmill: %+v", in)
	}
	// The app needs every field that does not apply too.
	b, _ := json.Marshal(easy)
	for _, k := range []string{"kind", "kilometers", "tempo_minutes", "reps", "rep_meters", "recovery_seconds", "warmup_minutes", "cooldown_minutes"} {
		if !strings.Contains(string(b), `"`+k+`":`) {
			t.Errorf("%s missing in %s", k, b)
		}
	}
}

func TestRunSpecSize(t *testing.T) {
	zones := []paceZone{{"easy", 325, 358}, {"tempo", 283, 294}, {"interval", 264, 275}}
	// The same numbers as the app's test (RunWorkoutTests): 10 + 5 min easy, 6 x (400 m + 90 s).
	min, km := runSpec{Kind: "intervals", Reps: 6, RepMeters: 400, RecoverySeconds: 90, WarmupMinutes: 10, CooldownMinutes: 5}.size(zones)
	if min != 35 || km != 6.2 {
		t.Fatalf("intervals %d min %.1f km", min, km)
	}
	if min, km = (runSpec{Kind: "easy", Kilometers: 7.5}).size(zones); min != 43 || km != 7.5 {
		t.Fatalf("easy %d min %.1f km", min, km)
	}
	if min, _ = (runSpec{Kind: "intervals", Reps: 3, RepSeconds: ptrTo(480), RepPace: "tempo", RecoverySeconds: 120}).size(nil); min != 30 {
		t.Fatalf("by time %d min", min)
	}
}

func TestExpandPlanKeepsRuns(t *testing.T) {
	in := eventInput{Name: "10 km", Date: "2027-01-10", Sport: "running", DistanceKM: 10}
	w, err := validateEventInput(&in, testToday)
	if err != nil {
		t.Fatal(err)
	}
	p, err := expandPlan(`{"weeks":[{"week":2,"sessions":[
	 {"day":"tue","sport":"running","title":"6 x 800 m","duration_min":99,"intensity":"hard","run":{"kind":"intervals","reps":6,"rep_meters":800,"recovery_seconds":120,"warmup_minutes":15,"cooldown_minutes":10}},
	 {"day":"thu","sport":"running","title":"Heuvels","duration_min":40,"intensity":"hard","run":{"kind":"hills"}},
	 {"day":"sat","sport":"cycling","title":"Rit","duration_min":60,"run":{"kind":"easy","kilometers":5}}]}]}`, in, w)
	if err != nil {
		t.Fatal(err)
	}
	sizeRuns(&p, nil)
	s := p.Weeks[1].Sessions
	if s[0].Run == nil || s[0].Run.Reps != 6 || s[0].DurationMin == 99 || s[0].DistanceKM < 8 {
		t.Errorf("intervals %+v %+v", s[0], s[0].Run)
	}
	if s[1].Run != nil || s[1].DurationMin != 40 {
		t.Errorf("an unusable run keeps the session as text: %+v", s[1])
	}
	if s[2].Run != nil {
		t.Errorf("a ride has no run: %+v", s[2])
	}
}

func TestRunAfterUpdate(t *testing.T) {
	old := PlannedSession{Sport: "running", DurationMin: 50, DistanceKM: 9, Intensity: "hard", Run: &runSpec{Kind: "tempo", TempoMinutes: 20}}
	same := planRequest{Date: "2027-01-02", Sport: "running", Title: "Andere naam", DurationMin: 50, DistanceKM: 9, Intensity: "hard"}
	if runAfter(old, same) != old.Run {
		t.Error("the website ticks a session off without knowing the run: it stays")
	}
	longer, ride := same, same
	longer.DistanceKM = 12
	ride.Sport = "hockey"
	if runAfter(old, longer) != nil || runAfter(old, ride) != nil {
		t.Error("another training: the old steps go")
	}
	own := same
	own.Run = &runSpec{Kind: "easy", Kilometers: 6}
	if runAfter(old, own) != own.Run {
		t.Error("a new run wins")
	}
	if msg := validatePlanRequest(planRequest{Date: "2027-01-02", Sport: "cycling", Run: own.Run}); msg == "" {
		t.Error("a ride with a run accepted")
	}
	if msg := validatePlanRequest(planRequest{Date: "2027-01-02", Sport: "running", Run: &runSpec{Kind: "easy", Kilometers: 900}}); msg == "" {
		t.Error("900 km accepted")
	}
}
