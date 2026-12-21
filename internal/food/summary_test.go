package food

import (
	"testing"
	"time"
)

func TestNextAt(t *testing.T) {
	loc, _ := time.LoadLocation("Europe/Brussels")
	cases := map[string]struct{ now, want time.Time }{
		"before 22":  {time.Date(2026, 3, 2, 10, 0, 0, 0, loc), time.Date(2026, 3, 2, 22, 0, 0, 0, loc)},
		"at 22":      {time.Date(2026, 3, 2, 22, 0, 0, 0, loc), time.Date(2026, 3, 3, 22, 0, 0, 0, loc)},
		"after 22":   {time.Date(2026, 3, 2, 23, 30, 0, 0, loc), time.Date(2026, 3, 3, 22, 0, 0, 0, loc)},
		"utc input":  {time.Date(2026, 3, 2, 21, 30, 0, 0, time.UTC), time.Date(2026, 3, 3, 22, 0, 0, 0, loc)},
		"dst change": {time.Date(2026, 3, 29, 1, 0, 0, 0, loc), time.Date(2026, 3, 29, 22, 0, 0, 0, loc)},
	}
	for name, c := range cases {
		if got := nextAt(c.now, 22, loc); !got.Equal(c.want) {
			t.Errorf("%s: %v want %v", name, got, c.want)
		}
	}
}
