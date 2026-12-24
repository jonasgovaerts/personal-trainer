package coach

import (
	"strings"
	"testing"
)

func TestValidatePlanRequest(t *testing.T) {
	valid := planRequest{
		Date:        "2026-12-22",
		Sport:       "running",
		Title:       "Interval run",
		DurationMin: 50,
		DistanceKM:  10.5,
		Intensity:   "hard",
	}

	tests := []struct {
		name  string
		req   planRequest
		valid bool
	}{
		{name: "valid full session", req: valid, valid: true},
		{name: "valid minimal rest day", req: planRequest{Date: "2026-12-22", Sport: "rest"}, valid: true},
		{name: "valid empty intensity", req: planRequest{Date: "2026-12-22", Sport: "cycling", Intensity: ""}, valid: true},
		{name: "valid zero duration and distance", req: planRequest{Date: "2026-12-22", Sport: "strength", DurationMin: 0, DistanceKM: 0}, valid: true},
		{name: "empty date", req: planRequest{Date: "", Sport: "running"}, valid: false},
		{name: "bad date format", req: planRequest{Date: "22-12-2026", Sport: "running"}, valid: false},
		{name: "impossible date", req: planRequest{Date: "2026-02-30", Sport: "running"}, valid: false},
		{name: "bad sport", req: planRequest{Date: "2026-12-22", Sport: "chess"}, valid: false},
		{name: "hockey", req: planRequest{Date: "2026-12-22", Sport: "hockey", DurationMin: 75}, valid: true},
		{name: "game or run, decided later", req: planRequest{Date: "2026-12-26", Sport: "choice"}, valid: true},
		{name: "bad intensity", req: planRequest{Date: "2026-12-22", Sport: "running", Intensity: "super"}, valid: false},
		{name: "negative duration", req: planRequest{Date: "2026-12-22", Sport: "running", DurationMin: -5}, valid: false},
		{name: "duration above max", req: planRequest{Date: "2026-12-22", Sport: "running", DurationMin: 1441}, valid: false},
		{name: "negative distance", req: planRequest{Date: "2026-12-22", Sport: "cycling", DistanceKM: -1}, valid: false},
		{name: "distance above max", req: planRequest{Date: "2026-12-22", Sport: "cycling", DistanceKM: 1001}, valid: false},
		{name: "valid 90-char title", req: planRequest{Date: "2026-12-22", Sport: "running", Title: strings.Repeat("a", 90)}, valid: true},
		{name: "title too long (101 chars)", req: planRequest{Date: "2026-12-22", Sport: "running", Title: strings.Repeat("a", 101)}, valid: false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			errMsg := validatePlanRequest(tt.req)
			if tt.valid && errMsg != "" {
				t.Errorf("expected valid, got error: %q", errMsg)
			}
			if !tt.valid && errMsg == "" {
				t.Error("expected an error, got none")
			}
		})
	}
}
