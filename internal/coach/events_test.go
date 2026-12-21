package coach

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/user/personal-trainer/internal/events"
)

type sent struct{ types []string }

func (s *sent) Send(_ string, v []byte) {
	var ev struct{ Type string }
	_ = json.Unmarshal(v, &ev)
	s.types = append(s.types, ev.Type)
}

func TestWorkoutEvents(t *testing.T) {
	c := &sent{}
	events.SetDefault(&events.Emitter{Sender: c, Username: "u", Lookup: func(string) (uint, error) { return 1, nil }})
	defer events.SetDefault(nil)
	s := PlannedSession{ID: 5, UserID: 1, Date: time.Date(2026, 3, 2, 0, 0, 0, 0, time.UTC), Sport: "running", DurationMin: 40}
	_ = s.AfterCreate(nil)
	rest := PlannedSession{ID: 6, UserID: 1, Sport: "rest"}
	_ = rest.AfterCreate(nil)
	s.Completed = true
	noteCompleted(false, s) // became done
	noteCompleted(true, s)  // was already done
	s.Completed = false
	noteCompleted(false, s) // not done
	other := s
	other.UserID, other.Completed = 2, true
	noteCompleted(false, other) // someone else
	if len(c.types) != 2 || c.types[0] != "coach.workout.planned" || c.types[1] != "coach.workout.done" {
		t.Fatalf("events %v", c.types)
	}
}
