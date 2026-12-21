package events

import (
	"encoding/json"
	"testing"
)

type capture struct{ keys, values []string }

func (c *capture) Send(key string, value []byte) {
	c.keys = append(c.keys, key)
	c.values = append(c.values, string(value))
}

func TestEmit(t *testing.T) {
	c := &capture{}
	lookups := 0
	e := &Emitter{Source: "personal-trainer/test", Sender: c, Username: "tester",
		Lookup: func(u string) (uint, error) { lookups++; return 7, nil }}
	e.Emit(7, "coach.workout.done", "workout/plan-1", map[string]any{"workout_id": "plan-1", "date": "2026-03-02"})
	e.Emit(8, "coach.workout.done", "workout/plan-2", map[string]any{"workout_id": "plan-2", "date": "2026-03-02"})
	if len(c.values) != 1 || c.keys[0] != "workout/plan-1" || lookups != 1 {
		t.Fatalf("sent %d (only user 7 may be sent), lookups %d", len(c.values), lookups)
	}
	var ev map[string]any
	if err := json.Unmarshal([]byte(c.values[0]), &ev); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"specversion", "id", "source", "type", "time", "context", "data"} {
		if ev[k] == nil || ev[k] == "" {
			t.Errorf("envelope lacks %s", k)
		}
	}
	if ev["context"] != "private" || ev["specversion"] != "1.0" {
		t.Fatalf("envelope %v", ev)
	}
	(&Emitter{}).Emit(7, "x", "y", nil) // off: no panic
	var nilE *Emitter
	nilE.Emit(7, "x", "y", nil)
	if Default().Sender != nil && defaultEmitter == nil {
		t.Fatal("default before Init must be inactive")
	}
}

func TestUnknownUserNeverSends(t *testing.T) {
	c := &capture{}
	e := &Emitter{Sender: c, Username: "nobody", Lookup: func(string) (uint, error) { return 0, nil }}
	e.Emit(0, "coach.workout.done", "s", nil)
	if len(c.values) != 0 {
		t.Fatal("sent for an unknown user")
	}
}
