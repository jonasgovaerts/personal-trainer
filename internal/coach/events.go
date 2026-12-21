package coach

import (
	"fmt"

	"gorm.io/gorm"

	"github.com/user/personal-trainer/internal/events"
)

// AfterCreate announces every new planned session (web, MCP and generated event plans).
func (s *PlannedSession) AfterCreate(_ *gorm.DB) error {
	if s.Sport == "rest" {
		return nil
	}
	events.Default().Emit(s.UserID, "coach.workout.planned", fmt.Sprintf("workout/plan-%d", s.ID), map[string]any{
		"workout_id": fmt.Sprintf("plan-%d", s.ID), "date": s.Date.Format("2006-01-02"), "kind": s.Sport,
		"title": s.Title, "minutes": s.DurationMin,
	})
	return nil
}

// noteCompleted announces a session that just became completed.
func noteCompleted(wasCompleted bool, s PlannedSession) {
	if wasCompleted || !s.Completed || s.Sport == "rest" {
		return
	}
	events.Default().Emit(s.UserID, "coach.workout.done", fmt.Sprintf("workout/plan-%d", s.ID), map[string]any{
		"workout_id": fmt.Sprintf("plan-%d", s.ID), "date": s.Date.Format("2006-01-02"), "kind": s.Sport,
		"minutes": s.DurationMin,
	})
}
