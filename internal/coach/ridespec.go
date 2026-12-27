package coach

import (
	"errors"
	"fmt"
	"strings"
)

// rideSpec is what to ride, step by step, with targets in % of FTP (the iOS
// app's RideDraft, jg-hub ios/JGKit RideWorkout.swift: same JSON). Every field
// is always sent; the app needs them all.
type rideSpec struct {
	Kind            string `json:"kind"`        // recovery, endurance (one steady block), tempo, threshold, vo2max (repeats)
	Minutes         int    `json:"minutes"`     // recovery and endurance
	Reps            int    `json:"reps"`        // the others
	RepSeconds      int    `json:"rep_seconds"` // length of one repeat
	RecoverySeconds int    `json:"recovery_seconds"`
	WarmupMinutes   int    `json:"warmup_minutes"`
	CooldownMinutes int    `json:"cooldown_minutes"`
	Low             int    `json:"low"` // target, % of FTP
	High            int    `json:"high"`
}

var errRideSpec = errors.New("Ride must be recovery, endurance, tempo, threshold or vo2max with sensible sizes")

// newRide has the usual sizes and target of a kind.
func newRide(kind string) rideSpec {
	r := rideSpec{Kind: kind, Minutes: 60, Reps: 3, RepSeconds: 900, RecoverySeconds: 300, WarmupMinutes: 10, CooldownMinutes: 10, Low: 80, High: 85}
	switch kind {
	case "recovery":
		r.Minutes, r.Low, r.High = 45, 45, 55
	case "endurance":
		r.Low, r.High = 60, 70
	case "threshold":
		r.Reps, r.RepSeconds, r.RecoverySeconds, r.Low, r.High = 4, 480, 240, 95, 100
	case "vo2max":
		r.Reps, r.RepSeconds, r.RecoverySeconds, r.Low, r.High = 5, 180, 180, 110, 115
	}
	return r
}

func (r rideSpec) steady() bool { return r.Kind == "recovery" || r.Kind == "endurance" }

func (r rideSpec) check() error {
	ok := r.Low >= 30 && r.Low <= r.High && r.High <= 200
	switch r.Kind {
	case "recovery", "endurance":
		ok = ok && within(r.Minutes, 5, 720)
	case "tempo", "threshold", "vo2max":
		ok = ok && within(r.Reps, 1, 30) && within(r.RepSeconds, 10, 7200) && within(r.RecoverySeconds, 10, 1800) &&
			within(r.WarmupMinutes, 0, 60) && within(r.CooldownMinutes, 0, 60)
	default:
		ok = false
	}
	if !ok {
		return errRideSpec
	}
	return nil
}

// rideFor is the ride of a session: its own steps, else steps that fit its
// duration and intensity; nil for anything that is no training ride.
func rideFor(s PlannedSession) *rideSpec {
	if s.Sport != "cycling" || s.Intensity == "race" {
		return nil
	}
	if s.Ride != nil {
		return s.Ride
	}
	kind := map[string]string{"moderate": "tempo", "hard": "threshold"}[s.Intensity]
	if kind == "" || (s.DurationMin > 0 && s.DurationMin < 35) {
		kind = "endurance"
	}
	r := newRide(kind)
	if s.DurationMin > 0 {
		if r.steady() {
			r.Minutes = min(max(s.DurationMin, 5), 720)
		} else {
			each := (r.RepSeconds + r.RecoverySeconds) / 60
			r.Reps = min(max((s.DurationMin-r.WarmupMinutes-r.CooldownMinutes)/each, 1), 6)
			// What is left goes to the warm-up, so the ride takes as long as planned.
			r.WarmupMinutes = min(max(s.DurationMin-r.Reps*each-r.CooldownMinutes, 5), 60)
		}
	}
	return &r
}

// text is the workout as Intervals.icu reads it.
func (r rideSpec) text() string {
	length := func(seconds int) string {
		if seconds%60 == 0 {
			return fmt.Sprintf("%dm", seconds/60)
		}
		return fmt.Sprintf("%ds", seconds)
	}
	if r.steady() {
		return fmt.Sprintf("- %dm %d-%d%%", r.Minutes, r.Low, r.High)
	}
	var b strings.Builder
	if r.WarmupMinutes > 0 {
		fmt.Fprintf(&b, "Warmup\n- %dm 50-60%%\n\n", r.WarmupMinutes)
	}
	fmt.Fprintf(&b, "%dx\n- %s %d-%d%%\n- %s 45-55%%\n", r.Reps, length(r.RepSeconds), r.Low, r.High, length(r.RecoverySeconds))
	if r.CooldownMinutes > 0 {
		fmt.Fprintf(&b, "\nCooldown\n- %dm 45-55%%\n", r.CooldownMinutes)
	}
	return strings.TrimSpace(b.String())
}

// rideAfter is the ride of a session after an update, like runAfter.
func rideAfter(old PlannedSession, req planRequest) *rideSpec {
	if req.Ride != nil || req.Sport != "cycling" {
		return req.Ride
	}
	if old.Sport == "cycling" && old.DurationMin == req.DurationMin && old.Intensity == req.Intensity {
		return old.Ride
	}
	return nil
}
