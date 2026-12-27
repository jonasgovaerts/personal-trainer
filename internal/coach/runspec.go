package coach

import (
	"errors"
	"math"
	"strings"
)

// runSpec is what to run, step by step, so the app can send it to the watch
// exactly (the iOS app's RunDraft, jg-hub ios/JGKit RunWorkout.swift: same JSON).
// Every field without omitempty is always sent; the app needs them all.
type runSpec struct {
	Kind         string  `json:"kind"`       // easy, long, tempo, intervals
	Kilometers   float64 `json:"kilometers"` // easy and long
	TempoMinutes int     `json:"tempo_minutes"`
	Reps         int     `json:"reps"`
	RepMeters    int     `json:"rep_meters"`
	// RepSeconds: repeats by time instead of distance (3 x 8 min).
	RepSeconds      *int   `json:"rep_seconds,omitempty"`
	RepPace         string `json:"rep_pace,omitempty"` // interval (default) or tempo
	RecoverySeconds int    `json:"recovery_seconds"`
	WarmupMinutes   int    `json:"warmup_minutes"`
	CooldownMinutes int    `json:"cooldown_minutes"`
	Indoor          bool   `json:"indoor,omitempty"` // on a treadmill
}

var errRunSpec = errors.New("Run must be easy, long, tempo or intervals with sensible sizes")

func within(v, lo, hi int) bool { return v >= lo && v <= hi }

func (r runSpec) check() error {
	ok := within(r.WarmupMinutes, 0, 45) && within(r.CooldownMinutes, 0, 45)
	switch r.Kind {
	case "easy", "long":
		ok = ok && r.Kilometers >= 1 && r.Kilometers <= 60
	case "tempo":
		ok = ok && within(r.TempoMinutes, 5, 120)
	case "intervals":
		ok = ok && within(r.Reps, 1, 30) && within(r.RecoverySeconds, 10, 900) && (r.RepPace == "" || r.RepPace == "interval" || r.RepPace == "tempo")
		if r.RepSeconds != nil {
			ok = ok && within(*r.RepSeconds, 10, 3600)
		} else {
			ok = ok && within(r.RepMeters, 50, 10000)
		}
	default:
		ok = false
	}
	if !ok {
		return errRunSpec
	}
	return nil
}

// tidy fills in what the AI left out or what does not apply; nil when the rest
// makes no run (the session then keeps only its text). distance is the session's.
func (r *runSpec) tidy(distance float64) *runSpec {
	if r == nil {
		return nil
	}
	t := *r
	t.Kind = strings.ToLower(strings.TrimSpace(t.Kind))
	t.RepPace = strings.ToLower(strings.TrimSpace(t.RepPace))
	if t.RepPace == "interval" {
		t.RepPace = ""
	}
	if t.RepSeconds != nil && *t.RepSeconds <= 0 {
		t.RepSeconds = nil
	}
	if t.RepMeters > 0 && t.RepSeconds != nil {
		t.RepSeconds = nil // both given: the distance counts
	}
	switch t.Kind {
	case "easy", "long":
		if t.Kilometers == 0 {
			t.Kilometers = distance
		}
		t.Kilometers = math.Round(t.Kilometers*2) / 2
		t.TempoMinutes, t.Reps, t.RepMeters, t.RepSeconds, t.RepPace = 0, 0, 0, nil, ""
		t.RecoverySeconds, t.WarmupMinutes, t.CooldownMinutes = 0, 0, 0
	case "intervals":
		if t.RecoverySeconds == 0 {
			t.RecoverySeconds = 90
		}
	}
	if err := t.check(); err != nil {
		return nil
	}
	// Defaults for the fields that do not apply: the app shows them when the kind is changed there.
	if t.Kilometers == 0 {
		t.Kilometers = 5
	}
	if t.TempoMinutes == 0 {
		t.TempoMinutes = 20
	}
	if t.Reps == 0 {
		t.Reps = 6
	}
	if t.RepMeters == 0 {
		t.RepMeters = 400
	}
	if t.RecoverySeconds == 0 {
		t.RecoverySeconds = 90
	}
	return &t
}

// size estimates minutes and km from the pace zones, as the app does.
func (r runSpec) size(zones []paceZone) (minutes int, km float64) {
	pace := func(name string, def float64) float64 { // seconds per km
		for _, z := range zones {
			if z.Name == name && z.Fast > 0 && z.Slow > 0 {
				return float64(z.Fast+z.Slow) / 2
			}
		}
		return def
	}
	easy, tempo, interval := pace("easy", 400), pace("tempo", 340), pace("interval", 310)
	var sec, m float64
	byTime := func(s, p float64) { sec, m = sec+s, m+s/p*1000 }
	byDistance := func(d, p float64) { sec, m = sec+d/1000*p, m+d }
	if r.Kind == "easy" || r.Kind == "long" {
		byDistance(r.Kilometers*1000, easy)
	} else {
		byTime(float64(r.WarmupMinutes+r.CooldownMinutes)*60, easy)
	}
	switch r.Kind {
	case "tempo":
		byTime(float64(r.TempoMinutes)*60, tempo)
	case "intervals":
		p := interval
		if r.RepPace == "tempo" {
			p = tempo
		}
		for range r.Reps {
			if r.RepSeconds != nil {
				byTime(float64(*r.RepSeconds), p)
			} else {
				byDistance(float64(r.RepMeters), p)
			}
			byTime(float64(r.RecoverySeconds), 480)
		}
	}
	return int(math.Round(sec / 60)), math.Round(m/100) / 10
}

// sizeRuns makes duration and distance of the runs in a plan agree with their steps.
func sizeRuns(p *planPreview, zones []paceZone) {
	for i := range p.Weeks {
		for j := range p.Weeks[i].Sessions {
			s := &p.Weeks[i].Sessions[j]
			if s.Run != nil {
				s.DurationMin, s.DistanceKM = s.Run.size(zones)
			}
		}
	}
}

// runAfter is the run of a session after an update. Clients that do not know about
// runs leave it out: it stays while the session is still the same training.
func runAfter(old PlannedSession, req planRequest) *runSpec {
	if req.Run != nil || req.Sport != "running" {
		return req.Run
	}
	if old.Sport == "running" && old.DurationMin == req.DurationMin && old.DistanceKM == req.DistanceKM && old.Intensity == req.Intensity {
		return old.Run
	}
	return nil
}
