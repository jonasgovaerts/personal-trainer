package coach

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

// fakeICU is Intervals.icu with only what the sync uses.
type fakeICU struct {
	events map[int]icuEvent
	next   int
	writes int
	fail   int // status for every request, 0 = work
}

func (f *fakeICU) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if _, key, _ := r.BasicAuth(); key != "k" {
		f.fail = 401
	}
	if f.fail != 0 {
		w.WriteHeader(f.fail)
		return
	}
	id, _ := strconv.Atoi(strings.TrimPrefix(r.URL.Path, "/events/"))
	var e icuEvent
	_ = json.NewDecoder(r.Body).Decode(&e)
	switch {
	case r.URL.Path == "" || r.URL.Path == "/":
		_, _ = w.Write([]byte(`{"sportSettings":[{"types":["Run"],"ftp":null},{"types":["Ride","VirtualRide"],"ftp":280}]}`))
		return
	case r.Method == "GET":
		out := []icuEvent{}
		for _, e := range f.events {
			if d := e.Start[:10]; d >= r.URL.Query().Get("oldest") && d <= r.URL.Query().Get("newest") {
				out = append(out, e)
			}
		}
		_ = json.NewEncoder(w).Encode(out)
		return
	case r.Method == "POST":
		f.next++
		e.ID = f.next
		f.events[e.ID] = e
	case r.Method == "PUT":
		e.ID = id
		f.events[id] = e
	case r.Method == "DELETE":
		delete(f.events, id)
	}
	f.writes++
	_, _ = w.Write([]byte(`{}`))
}

func TestGarminFollowsThePlan(t *testing.T) {
	now := time.Date(2026, 12, 28, 9, 0, 0, 0, time.UTC)
	day := func(d int) time.Time { return time.Date(2026, 12, d, 0, 0, 0, 0, time.UTC) }
	icu := &fakeICU{events: map[int]icuEvent{
		900: {ID: 900, Start: "2026-12-30T00:00:00", Name: "Mijn eigen rit", Description: "- 1h 60%"},
		901: {ID: 901, ExternalID: "from-another-app", Start: "2026-12-30T00:00:00", Name: "Andere app"},
	}, next: 1000}
	srv := httptest.NewServer(icu)
	defer srv.Close()

	threshold := newRide("threshold")
	plan := []PlannedSession{
		{ID: 1, Date: day(29), Sport: "cycling", Title: "Drempel", DurationMin: 68, Intensity: "hard", Ride: &threshold},
		{ID: 2, Date: day(31), Sport: "cycling", DurationMin: 90, Intensity: "easy"},
		{ID: 3, Date: day(30), Sport: "cycling", Title: "Koers", Intensity: "race"},
	}
	var planErr error
	g := newGarminSync("k", srv.URL)
	g.plan = func(_, _ string) (uint, []PlannedSession, error) { return 7, plan, planErr }
	sync := func(writes int) {
		t.Helper()
		icu.writes = 0
		if err := g.sync(context.Background(), now); err != nil {
			t.Fatal(err)
		}
		if icu.writes != writes {
			t.Fatalf("%d writes, want %d: %+v", icu.writes, writes, icu.events)
		}
	}
	ours := func() map[string]icuEvent {
		out := map[string]icuEvent{}
		for _, e := range icu.events {
			if strings.HasPrefix(e.ExternalID, garminPrefix) {
				out[e.ExternalID] = e
			}
		}
		return out
	}

	sync(2)
	if e := ours()["jg-plan-1"]; e.Name != "Drempel" || e.Start != "2026-12-29T00:00:00" || !strings.Contains(e.Description, "4x\n- 8m 95-100%\n- 4m 45-55%") {
		t.Fatalf("%+v", e)
	}
	if e := ours()["jg-plan-2"]; e.Name != "Rit" || e.Description != "- 90m 60-70%" {
		t.Fatalf("%+v", e)
	}
	sync(0) // nothing twice
	if s := g.status(7); !s.Enabled || s.FTP != 280 || len(s.Sessions) != 2 || s.Problem != "" {
		t.Fatalf("%+v", s)
	}
	if s := g.status(8); s.Enabled || s.FTP != 0 {
		t.Fatalf("somebody else sees %+v", s)
	}

	plan[0].Date = day(30) // moved
	sync(1)
	plan[1].Completed = true // done stays
	sync(0)

	// Nothing is removed while the plan cannot be read.
	planErr = errors.New("database down")
	before := len(icu.events)
	if g.sync(context.Background(), now) == nil || len(icu.events) != before || g.status(7).Problem == "" {
		t.Fatal("removed rides without knowing the plan")
	}
	planErr = nil

	plan = plan[1:] // the first is gone
	sync(1)
	if len(ours()) != 1 || icu.events[900].Name != "Mijn eigen rit" || icu.events[901].Name != "Andere app" {
		t.Fatalf("%+v", icu.events)
	}

	icu.fail = 401
	if err := g.sync(context.Background(), now); !errors.Is(err, errGarminKey) || !strings.Contains(g.status(7).Problem, "sleutel") {
		t.Fatalf("%v %+v", err, g.status(7))
	}
	var off *garminSync
	if s := off.status(7); s.Enabled || s.Sessions == nil {
		t.Fatalf("off: %+v", s)
	}
}

func TestRideSpec(t *testing.T) {
	for _, k := range []string{"recovery", "endurance", "tempo", "threshold", "vo2max"} {
		if err := newRide(k).check(); err != nil {
			t.Errorf("%s: %v", k, err)
		}
	}
	bad := newRide("tempo")
	bad.High = 20
	if bad.check() == nil || (rideSpec{Kind: "sprint", Low: 90, High: 95}).check() == nil {
		t.Error("nonsense accepted")
	}
	// A ride without steps gets steps that take as long as planned.
	for _, in := range []string{"easy", "moderate", "hard", ""} {
		for _, minutes := range []int{0, 3, 20, 35, 60, 75, 90, 150, 1440} {
			r := rideFor(PlannedSession{Sport: "cycling", Intensity: in, DurationMin: minutes})
			if r == nil || r.check() != nil {
				t.Fatalf("%q %d: %+v", in, minutes, r)
			}
			total := r.Minutes
			if !r.steady() {
				total = r.WarmupMinutes + r.CooldownMinutes + r.Reps*(r.RepSeconds+r.RecoverySeconds)/60
			}
			if minutes >= 35 && minutes <= 120 && total != minutes {
				t.Errorf("%q %d min became %d: %+v", in, minutes, total, r)
			}
		}
	}
	if rideFor(PlannedSession{Sport: "running"}) != nil || rideFor(PlannedSession{Sport: "cycling", Intensity: "race"}) != nil {
		t.Error("no training ride")
	}

	own := newRide("vo2max")
	old := PlannedSession{Sport: "cycling", DurationMin: 50, Intensity: "hard", Ride: &own}
	req := planRequest{Date: "2027-01-02", Sport: "cycling", DurationMin: 50, Intensity: "hard"}
	if rideAfter(old, req) != old.Ride {
		t.Error("ticking off keeps the steps")
	}
	req.DurationMin = 80
	if rideAfter(old, req) != nil {
		t.Error("another ride: the old steps go")
	}
	if validatePlanRequest(planRequest{Date: "2027-01-02", Sport: "running", Ride: &own}) == "" {
		t.Error("a run with a ride accepted")
	}
}
