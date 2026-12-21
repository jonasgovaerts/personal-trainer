package food

import (
	"context"
	"log"
	"time"

	"gorm.io/gorm"

	"github.com/user/personal-trainer/internal/events"
)

// DayTotals are the logged nutrition of one day.
type DayTotals struct {
	Items   int
	Kcal    int
	Protein float64
	Carbs   float64
	Fat     float64
}

// Totals sums the logs of userID on the local day of day.
func Totals(db *gorm.DB, userID uint, day time.Time, loc *time.Location) (DayTotals, error) {
	d := day.In(loc)
	start := time.Date(d.Year(), d.Month(), d.Day(), 0, 0, 0, 0, loc)
	var t DayTotals
	err := db.Raw(`SELECT count(*) AS items, coalesce(sum(calories), 0) AS kcal, coalesce(sum(protein), 0) AS protein,
		coalesce(sum(carbs), 0) AS carbs, coalesce(sum(fat), 0) AS fat FROM nutrition_logs
		WHERE user_id = ? AND timestamp >= ? AND timestamp < ?`, userID, start, start.AddDate(0, 0, 1)).Scan(&t).Error
	return t, err
}

// nextAt returns the next time hour:00 in loc after now.
func nextAt(now time.Time, hour int, loc *time.Location) time.Time {
	n := now.In(loc)
	t := time.Date(n.Year(), n.Month(), n.Day(), hour, 0, 0, 0, loc)
	if !t.After(n) {
		t = t.AddDate(0, 0, 1)
	}
	return t
}

// StartDaySummary emits food.day.summary every day at 22:00 Europe/Brussels for the event user, when anything was
// logged that day. It does nothing when events are off.
func StartDaySummary(ctx context.Context, db *gorm.DB) {
	em := events.Default()
	if em.Sender == nil {
		return
	}
	loc, err := time.LoadLocation("Europe/Brussels")
	if err != nil {
		loc = time.UTC
	}
	go func() {
		for {
			at := nextAt(time.Now(), 22, loc)
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Until(at)):
			}
			sendDaySummary(db, em, at, loc)
		}
	}()
}

func sendDaySummary(db *gorm.DB, em *events.Emitter, day time.Time, loc *time.Location) {
	var id uint
	if err := db.Raw(`SELECT id FROM users WHERE username = ?`, em.Username).Scan(&id).Error; err != nil || id == 0 {
		return
	}
	t, err := Totals(db, id, day, loc)
	if err != nil {
		log.Printf("WARN: day summary: %v", err)
		return
	}
	if t.Items == 0 {
		return
	}
	date := day.In(loc).Format("2006-01-02")
	em.Emit(id, "food.day.summary", "food/day/"+date, map[string]any{"date": date, "kcal": t.Kcal,
		"protein_g": round1(t.Protein), "carbs_g": round1(t.Carbs), "fat_g": round1(t.Fat), "items": t.Items})
}
