package coach

import (
	"strings"
	"testing"
	"time"
)

func TestActivityKind(t *testing.T) {
	for name, want := range map[string]string{
		"Outdoor Run": "running", "Indoor Run": "running", "Outdoor Cycling": "cycling", "Indoor Cycling": "cycling",
		"Pool Swim": "swimming", "Outdoor Walk": "walking", "Hiking": "walking", "Traditional Strength Training": "strength",
		"Skating Sports": "hockey", "High Intensity Interval Training": "other",
	} {
		if got := activityKind(name); got != want {
			t.Errorf("activityKind(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestToActivityOut(t *testing.T) {
	run := toActivityOut(mcpHealthActivity{ID: 1, Name: "Outdoor Run", DurationSec: 1800, DistanceKM: 6, ActiveEnergyKcal: 430.4})
	if run.Kind != "running" || run.PaceSecKM != 300 || run.SpeedKMH != 0 || run.Kcal != 430 {
		t.Errorf("run: %+v", run)
	}
	ride := toActivityOut(mcpHealthActivity{Name: "Outdoor Cycling", DurationSec: 3600, DistanceKM: 30.04})
	if ride.SpeedKMH != 30 || ride.PaceSecKM != 0 {
		t.Errorf("ride: %+v", ride)
	}
	skate := toActivityOut(mcpHealthActivity{Name: "Skating Sports", DurationSec: 3600})
	if skate.PaceSecKM != 0 || skate.SpeedKMH != 0 {
		t.Errorf("skating should have no pace or speed: %+v", skate)
	}
}

func TestSummarize(t *testing.T) {
	now := time.Date(2026, 12, 19, 12, 0, 0, 0, time.UTC)
	ago := func(days int) time.Time { return now.AddDate(0, 0, -days) }
	acts := []mcpHealthActivity{
		{Name: "Outdoor Run", Start: ago(3), DurationSec: 1800, DistanceKM: 6},    // 5:00/km
		{Name: "Outdoor Run", Start: ago(10), DurationSec: 1500, DistanceKM: 5},   // 5:00/km
		{Name: "Outdoor Run", Start: ago(40), DurationSec: 1250, DistanceKM: 5},   // 4:10/km, fastest outdoor
		{Name: "Indoor Run", Start: ago(20), DurationSec: 1000, DistanceKM: 5},    // 3:20/km treadmill, ignored for zones
		{Name: "Outdoor Run", Start: ago(150), DurationSec: 7200, DistanceKM: 20}, // old long run, outside 8w and 120d
		{Name: "Outdoor Cycling", Start: ago(100), DurationSec: 7200, DistanceKM: 60},
		{Name: "Outdoor Cycling", Start: ago(101), DurationSec: 3600, DistanceKM: 30},
		{Name: "Skating Sports", Start: ago(5), DurationSec: 3600},
		{Name: "Outdoor Run", Start: ago(200), DurationSec: 1800, DistanceKM: 6},             // older than 26 weeks
		{Name: "Outdoor Run", Start: now.AddDate(0, 0, 1), DurationSec: 1800, DistanceKM: 6}, // future, ignored
	}
	ts := summarize(acts, now)
	r, c := ts.Running, ts.Cycling
	if r.Sessions8w != 4 || r.Sessions26w != 5 || r.KMPerWeek8w != 2.6 || r.KMPerWeek4w != 4 || r.Longest8wKM != 6 || r.Longest26wKM != 20 {
		t.Errorf("running summary: %+v", r)
	}
	if r.LastDate != "2026-12-16" {
		t.Errorf("last run = %s", r.LastDate)
	}
	if c.Sessions8w != 0 || c.Sessions26w != 2 || c.PeakWeekKM26w != 90 || c.TypicalSpeed != 30 || c.LastDate != "2026-09-10" {
		t.Errorf("cycling summary: %+v", c)
	}
	if ts.Other8w != 1 {
		t.Errorf("other = %d", ts.Other8w)
	}
	if len(ts.PaceZones) != 4 || !strings.Contains(ts.ZonesFrom, "4:10/km") {
		t.Fatalf("zones should come from the 4:10/km outdoor run: %+v %s", ts.PaceZones, ts.ZonesFrom)
	}
	easy, interval := ts.PaceZones[0], ts.PaceZones[3]
	if easy.Name != "easy" || easy.Fast != 295 || easy.Slow != 325 || interval.Fast != 240 || interval.Slow != 250 {
		t.Errorf("zones: %+v", ts.PaceZones)
	}
	txt := ts.promptText()
	for _, want := range []string{"Recorded training", "0.5 runs/week", "Last ride 2026-09-10", "easy 4:55-5:25/km", "break of more than 4 weeks", "Other workouts"} {
		if !strings.Contains(txt, want) {
			t.Errorf("prompt text misses %q:\n%s", want, txt)
		}
	}
	if summarize(nil, now).promptText() != "" {
		t.Error("no workouts should give no prompt text")
	}
}

func TestStartVolume(t *testing.T) {
	low := sportSummary{Sessions26w: 41, KMPerWeek8w: 5.5, KMPerWeek4w: 2.7, PeakWeekKM26w: 24}
	if v := startVolume(low, 3, 3.5); v != 11 { // 7.2 -> minimum 3 x 3.5 = 10.5
		t.Errorf("low volume start = %v, want 11", v)
	}
	mid := sportSummary{Sessions26w: 30, KMPerWeek8w: 20, KMPerWeek4w: 25, PeakWeekKM26w: 30}
	if v := startVolume(mid, 4, 3.5); v != 30 { // 25 x 1.3 = 32.5, capped at the peak week 30
		t.Errorf("mid volume start = %v, want 30", v)
	}
	if v := startVolume(sportSummary{}, 3, 3.5); v != 0 {
		t.Errorf("no data start = %v, want 0", v)
	}
	ts := trainingSummary{Running: low, Cycling: sportSummary{Sessions26w: 47, PeakWeekKM26w: 300}}
	if txt := ts.volumeText("running", 3); !strings.Contains(txt, "running about 11 km") || strings.Contains(txt, "cycling") {
		t.Errorf("running volume text: %q", txt)
	}
	// Multisport, 4 sessions: 2 runs (min 7 km) and 2 rides (break: 0 km recent, min 40 km).
	if txt := ts.volumeText("multisport", 4); !strings.Contains(txt, "running about 7 km") || !strings.Contains(txt, "cycling about 40 km") {
		t.Errorf("multisport volume text: %q", txt)
	}
}
