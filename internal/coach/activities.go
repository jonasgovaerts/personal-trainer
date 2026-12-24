package coach

// Apple Health workouts (core's health_activities, filled by Health Auto Export)
// as seen by the coach: a history list for the app, and a training summary with
// estimated running pace zones that event plans start from. Coach only reads
// that table; core owns and migrates it.

import (
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"
)

// activityKind groups Apple workout names ("Outdoor Run", "Indoor Cycling", ...).
func activityKind(name string) string {
	n := strings.ToLower(name)
	switch {
	case strings.Contains(n, "run"):
		return "running"
	case strings.Contains(n, "cycl") || strings.Contains(n, "bik"):
		return "cycling"
	case strings.Contains(n, "swim"):
		return "swimming"
	case strings.Contains(n, "walk") || strings.Contains(n, "hik"):
		return "walking"
	case strings.Contains(n, "skat") || strings.Contains(n, "hockey"): // Apple calls ice hockey practice "Skating Sports"
		return "hockey"
	case strings.Contains(n, "strength") || strings.Contains(n, "functional") || strings.Contains(n, "core training"):
		return "strength"
	}
	return "other"
}

// activityOut is one workout for the app.
type activityOut struct {
	ID          uint      `json:"id"`
	Name        string    `json:"name"`
	Kind        string    `json:"kind"`
	Start       time.Time `json:"start"`
	DurationSec int       `json:"duration_sec"`
	DistanceKM  float64   `json:"distance_km"`
	Kcal        int       `json:"kcal"`
	AvgHR       int       `json:"avg_hr"`
	MaxHR       int       `json:"max_hr"`
	PaceSecKM   int       `json:"pace_sec_km,omitempty"` // running
	SpeedKMH    float64   `json:"speed_kmh,omitempty"`   // cycling
}

func toActivityOut(a mcpHealthActivity) activityOut {
	o := activityOut{ID: a.ID, Name: a.Name, Kind: activityKind(a.Name), Start: a.Start, DurationSec: a.DurationSec,
		DistanceKM: math.Round(a.DistanceKM*100) / 100, Kcal: int(math.Round(a.ActiveEnergyKcal)), AvgHR: a.AvgHeartRate, MaxHR: a.MaxHeartRate}
	if a.DistanceKM > 0.2 && a.DurationSec > 0 {
		switch o.Kind {
		case "running", "walking":
			o.PaceSecKM = int(math.Round(float64(a.DurationSec) / a.DistanceKM))
		case "cycling":
			o.SpeedKMH = math.Round(a.DistanceKM/(float64(a.DurationSec)/3600)*10) / 10
		}
	}
	return o
}

func loadActivities(userID uint, since time.Time) []mcpHealthActivity {
	var acts []mcpHealthActivity
	if DB == nil {
		return acts
	}
	// The table belongs to core; when it does not exist yet this simply returns nothing.
	DB.Where("user_id = ? AND start >= ?", userID, since).Order("start desc").Limit(1000).Find(&acts)
	return acts
}

// GetActivities lists Apple Health workouts of the last ?days= days (default 90, max 400).
func GetActivities(w http.ResponseWriter, r *http.Request) {
	days := 90
	if d, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && d > 0 {
		days = min(d, 400)
	}
	acts := loadActivities(GetCurrentUser(r).ID, time.Now().AddDate(0, 0, -days))
	out := make([]activityOut, 0, len(acts))
	for _, a := range acts {
		out = append(out, toActivityOut(a))
	}
	respondJSON(w, http.StatusOK, out)
}

// ---- training summary and pace zones ----

// paceZone is a running pace range in seconds per km (Fast <= Slow).
type paceZone struct {
	Name string `json:"name"` // easy, steady, tempo, interval
	Fast int    `json:"fast"`
	Slow int    `json:"slow"`
}

// sportSummary describes recorded training in one sport.
type sportSummary struct {
	Sessions8w    int     `json:"sessions_8w"`
	PerWeek8w     float64 `json:"per_week_8w"`
	KMPerWeek8w   float64 `json:"km_per_week_8w"`
	KMPerWeek4w   float64 `json:"km_per_week_4w"`
	Longest8wKM   float64 `json:"longest_8w_km"`
	Longest26wKM  float64 `json:"longest_26w_km"`
	PeakWeekKM26w float64 `json:"peak_week_km_26w"`
	TypicalPace   int     `json:"typical_pace_sec_km,omitempty"` // running, median of 8 weeks (26 if none)
	TypicalSpeed  float64 `json:"typical_speed_kmh,omitempty"`   // cycling
	LastDate      string  `json:"last_date,omitempty"`
	Sessions26w   int     `json:"sessions_26w"`
}

// trainingSummary is what event plans and the app know about recent training.
type trainingSummary struct {
	Running   sportSummary `json:"running"`
	Cycling   sportSummary `json:"cycling"`
	Other8w   int          `json:"other_sessions_8w"`
	PaceZones []paceZone   `json:"pace_zones"`
	// ZonesFrom explains the zones: the run they were derived from.
	ZonesFrom string `json:"zones_from,omitempty"`
}

func median(v []float64) float64 {
	if len(v) == 0 {
		return 0
	}
	s := append([]float64(nil), v...)
	sort.Float64s(s)
	if len(s)%2 == 1 {
		return s[len(s)/2]
	}
	return (s[len(s)/2-1] + s[len(s)/2]) / 2
}

func round1(f float64) float64 { return math.Round(f*10) / 10 }

// summarize computes the training summary from workouts (any order) as of now.
func summarize(acts []mcpHealthActivity, now time.Time) trainingSummary {
	var ts trainingSummary
	w8, w4, w26 := now.AddDate(0, 0, -56), now.AddDate(0, 0, -28), now.AddDate(0, 0, -182)
	type agg struct {
		s                 *sportSummary
		km8, km4          float64
		paces8, paces26   []float64
		speeds8, speeds26 []float64
		weekKM            map[string]float64
		last              time.Time
	}
	run := &agg{s: &ts.Running, weekKM: map[string]float64{}}
	ride := &agg{s: &ts.Cycling, weekKM: map[string]float64{}}
	var bestRun *mcpHealthActivity
	for i := range acts {
		a := acts[i]
		if a.Start.Before(w26) || a.Start.After(now) {
			continue
		}
		kind := activityKind(a.Name)
		var g *agg
		switch kind {
		case "running":
			g = run
		case "cycling":
			g = ride
		default:
			if !a.Start.Before(w8) {
				ts.Other8w++
			}
			continue
		}
		g.s.Sessions26w++
		y, wk := a.Start.ISOWeek()
		g.weekKM[fmt.Sprintf("%d-%02d", y, wk)] += a.DistanceKM
		g.s.Longest26wKM = math.Max(g.s.Longest26wKM, a.DistanceKM)
		if a.Start.After(g.last) {
			g.last = a.Start
		}
		hasPace := a.DistanceKM > 0.5 && a.DurationSec > 0
		if hasPace {
			if kind == "running" {
				g.paces26 = append(g.paces26, float64(a.DurationSec)/a.DistanceKM)
			} else {
				g.speeds26 = append(g.speeds26, a.DistanceKM/(float64(a.DurationSec)/3600))
			}
		}
		if !a.Start.Before(w8) {
			g.s.Sessions8w++
			g.km8 += a.DistanceKM
			g.s.Longest8wKM = math.Max(g.s.Longest8wKM, a.DistanceKM)
			if hasPace {
				if kind == "running" {
					g.paces8 = append(g.paces8, float64(a.DurationSec)/a.DistanceKM)
				} else {
					g.speeds8 = append(g.speeds8, a.DistanceKM/(float64(a.DurationSec)/3600))
				}
			}
		}
		if !a.Start.Before(w4) {
			g.km4 += a.DistanceKM
		}
		// Pace zones come from the fastest outdoor run of 4.5-15 km in the last 120 days.
		// Treadmill (indoor) distances are estimates, so indoor runs do not count.
		if kind == "running" && !strings.Contains(strings.ToLower(a.Name), "indoor") && a.DistanceKM >= 4.5 && a.DistanceKM <= 15 && a.DurationSec > 0 && !a.Start.Before(now.AddDate(0, 0, -120)) {
			if bestRun == nil || float64(a.DurationSec)/a.DistanceKM < float64(bestRun.DurationSec)/bestRun.DistanceKM {
				bestRun = &acts[i]
			}
		}
	}
	for _, g := range []*agg{run, ride} {
		g.s.PerWeek8w = round1(float64(g.s.Sessions8w) / 8)
		g.s.KMPerWeek8w = round1(g.km8 / 8)
		g.s.KMPerWeek4w = round1(g.km4 / 4)
		g.s.Longest8wKM = round1(g.s.Longest8wKM)
		g.s.Longest26wKM = round1(g.s.Longest26wKM)
		for _, km := range g.weekKM {
			g.s.PeakWeekKM26w = math.Max(g.s.PeakWeekKM26w, round1(km))
		}
		if !g.last.IsZero() {
			g.s.LastDate = g.last.Format("2006-01-02")
		}
	}
	if p := median(run.paces8); p > 0 {
		ts.Running.TypicalPace = int(math.Round(p))
	} else if p := median(run.paces26); p > 0 {
		ts.Running.TypicalPace = int(math.Round(p))
	}
	if v := median(ride.speeds8); v > 0 {
		ts.Cycling.TypicalSpeed = round1(v)
	} else if v := median(ride.speeds26); v > 0 {
		ts.Cycling.TypicalSpeed = round1(v)
	}
	ts.PaceZones = []paceZone{}
	if bestRun != nil {
		p := float64(bestRun.DurationSec) / bestRun.DistanceKM
		ts.PaceZones = paceZones(p)
		ts.ZonesFrom = fmt.Sprintf("%.1f km at %s on %s", bestRun.DistanceKM, fmtPace(int(math.Round(p))), bestRun.Start.Format("2006-01-02"))
	}
	return ts
}

// paceZones derives training paces from the pace of a recent hard-ish run of
// 5-10 km, used as a stand-in for 5-10 km race pace. Training runs are rarely
// all-out, so these zones err on the slow (safe) side. Multipliers follow the
// usual race-pace based zones (easy ~20-30 % slower than 5-10 km pace, tempo
// ~5-8 %, intervals at about that pace).
func paceZones(p float64) []paceZone {
	z := func(name string, fast, slow float64) paceZone {
		return paceZone{Name: name, Fast: int(math.Round(p * fast)), Slow: int(math.Round(p * slow))}
	}
	return []paceZone{
		z("easy", 1.18, 1.30),
		z("steady", 1.09, 1.15),
		z("tempo", 1.03, 1.07),
		z("interval", 0.96, 1.00),
	}
}

func fmtPace(sec int) string {
	if sec <= 0 {
		return "-"
	}
	return fmt.Sprintf("%d:%02d/km", sec/60, sec%60)
}

// promptText describes the summary for the plan prompt (English, compact).
func (ts trainingSummary) promptText() string {
	var b strings.Builder
	r, c := ts.Running, ts.Cycling
	if r.Sessions26w == 0 && c.Sessions26w == 0 {
		return ""
	}
	b.WriteString("Recorded training (Apple Watch, use this as the starting point; it is more reliable than the athlete's own description):\n")
	if r.Sessions26w > 0 {
		fmt.Fprintf(&b, "- Running, last 8 weeks: %.1f runs/week, %.1f km/week (last 4 weeks %.1f km/week), longest %.1f km, typical pace %s. Last 6 months: %d runs, peak week %.1f km, longest %.1f km. Last run %s.\n",
			r.PerWeek8w, r.KMPerWeek8w, r.KMPerWeek4w, r.Longest8wKM, fmtPace(r.TypicalPace), r.Sessions26w, r.PeakWeekKM26w, r.Longest26wKM, r.LastDate)
	} else {
		b.WriteString("- Running: no runs in the last 6 months.\n")
	}
	if c.Sessions26w > 0 {
		fmt.Fprintf(&b, "- Cycling, last 8 weeks: %.1f rides/week, %.1f km/week, longest %.1f km, typical speed %.1f km/h. Last 6 months: %d rides, peak week %.1f km, longest %.1f km. Last ride %s.\n",
			c.PerWeek8w, c.KMPerWeek8w, c.Longest8wKM, c.TypicalSpeed, c.Sessions26w, c.PeakWeekKM26w, c.Longest26wKM, c.LastDate)
	} else {
		b.WriteString("- Cycling: no rides in the last 6 months.\n")
	}
	if ts.Other8w > 0 {
		fmt.Fprintf(&b, "- Other workouts in the last 8 weeks (e.g. skating, strength, swimming): %d. Count them as training load.\n", ts.Other8w)
	}
	if len(ts.PaceZones) > 0 {
		parts := make([]string, 0, len(ts.PaceZones))
		for _, z := range ts.PaceZones {
			parts = append(parts, fmt.Sprintf("%s %s-%s", z.Name, strings.TrimSuffix(fmtPace(z.Fast), "/km"), fmtPace(z.Slow)))
		}
		fmt.Fprintf(&b, "- Running pace zones (estimated from %s): %s. Use these paces in the notes of running sessions.\n", ts.ZonesFrom, strings.Join(parts, ", "))
	}
	b.WriteString("- If a sport had a break of more than 4 weeks, restart it below its old level and build up again.\n")
	return b.String()
}

// startVolume is the suggested week-1 volume (km) in one sport for a plan with
// n sessions of that sport per week: recent volume + 30 %, at least a minimal
// session length per session, never above the best week of the last 6 months
// (unless that is below the minimum). 0 when nothing was recorded.
func startVolume(s sportSummary, n int, minPerSession float64) float64 {
	if s.Sessions26w == 0 || n <= 0 {
		return 0
	}
	v := math.Max(s.KMPerWeek4w, s.KMPerWeek8w) * 1.3
	v = math.Max(v, float64(n)*minPerSession)
	if s.PeakWeekKM26w > float64(n)*minPerSession {
		v = math.Min(v, s.PeakWeekKM26w)
	}
	return math.Round(v)
}

// volumeText is the explicit week-1 target for the plan prompt.
func (ts trainingSummary) volumeText(eventSport string, sessionsPerWeek int) string {
	var parts []string
	runN, rideN := sessionsPerWeek, sessionsPerWeek
	switch eventSport {
	case "running":
		rideN = 0
	case "cycling":
		runN = 0
	default: // multisport: split the sessions
		runN, rideN = (sessionsPerWeek+1)/2, sessionsPerWeek/2
	}
	if v := startVolume(ts.Running, runN, 3.5); v > 0 {
		parts = append(parts, fmt.Sprintf("running about %.0f km in total", v))
	}
	if v := startVolume(ts.Cycling, rideN, 20); v > 0 {
		parts = append(parts, fmt.Sprintf("cycling about %.0f km in total", v))
	}
	if len(parts) == 0 {
		return ""
	}
	return "- Week 1 volume (computed from the recorded training, follow it): " + strings.Join(parts, ", ") +
		". From there increase by at most 10% per week; recovery weeks lower.\n"
}

// GetTrainingSummary returns the summary and pace zones for the app.
func GetTrainingSummary(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	respondJSON(w, http.StatusOK, summarize(loadActivities(GetCurrentUser(r).ID, now.AddDate(0, 0, -182)), now))
}
