package coach

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"gorm.io/gorm"
)

// Planned rides go to the Garmin head unit through Intervals.icu, which puts them in the Garmin Connect calendar
// (Garmin's own Training API is for organizations). The plan is leading: every sync makes the rides of the coming
// weeks in Intervals.icu equal to it. Only events with our external id are ever changed or removed.
//
// Off without INTERVALS_API_KEY. Only for one user (EVENT_USERNAME, default jonas): the key is of their account.

const (
	garminPrefix = "jg-plan-"
	garminDays   = 28
	garminEvery  = 30 * time.Minute
)

type garminSync struct {
	key    string
	base   string
	client *http.Client
	kick   chan struct{}
	wait   time.Duration // after a change, because more often follow

	// plan returns the user's cycling sessions in [from, to].
	plan func(from, to string) (userID uint, rides []PlannedSession, err error)

	mu       sync.Mutex
	userID   uint
	ftp      int
	sent     []uint
	syncedAt time.Time
	problem  string
}

// garmin is nil when it is off.
var garmin *garminSync

// StartGarmin starts the sync in the background when there is a key.
func StartGarmin(db *gorm.DB) {
	key := strings.TrimSpace(os.Getenv("INTERVALS_API_KEY"))
	if key == "" {
		return
	}
	name := strings.TrimSpace(os.Getenv("EVENT_USERNAME"))
	if name == "" {
		name = "jonas"
	}
	g := newGarminSync(key, "https://intervals.icu/api/v1/athlete/0")
	g.plan = func(from, to string) (uint, []PlannedSession, error) {
		var id uint
		if err := db.Raw(`SELECT id FROM users WHERE username = ?`, name).Scan(&id).Error; err != nil {
			return 0, nil, err
		}
		if id == 0 {
			return 0, nil, errors.New("user not found")
		}
		var rides []PlannedSession
		err := db.Where("user_id = ? AND sport = ? AND DATE(date) BETWEEN ? AND ?", id, "cycling", from, to).
			Order("date asc, id asc").Find(&rides).Error
		return id, rides, err
	}
	garmin = g
	log.Printf("INFO: planned rides go to Garmin through Intervals.icu")
	go g.run()
}

func newGarminSync(key, base string) *garminSync {
	return &garminSync{key: key, base: base, client: &http.Client{Timeout: 20 * time.Second}, kick: make(chan struct{}, 1), wait: 2 * time.Second}
}

// planChanged asks for a sync soon; it never blocks.
func planChanged() {
	if garmin == nil {
		return
	}
	select {
	case garmin.kick <- struct{}{}:
	default:
	}
}

func (g *garminSync) run() {
	tick := time.NewTicker(garminEvery)
	for {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
		if err := g.sync(ctx, time.Now()); err != nil {
			log.Printf("WARN: rides to Garmin: %v", err)
		}
		cancel()
		select {
		case <-tick.C:
		case <-g.kick:
			time.Sleep(g.wait) // also lets a transaction commit
			select {
			case <-g.kick:
			default:
			}
		}
	}
}

type icuEvent struct {
	ID          int    `json:"id,omitempty"`
	ExternalID  string `json:"external_id,omitempty"`
	Category    string `json:"category"`
	Type        string `json:"type"`
	Start       string `json:"start_date_local"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

func (e icuEvent) same(o icuEvent) bool {
	return e.Type == o.Type && e.Start == o.Start && e.Name == o.Name && strings.TrimSpace(e.Description) == strings.TrimSpace(o.Description)
}

// call does one request. Errors hold the status only: never the key or what the service answered.
func (g *garminSync) call(ctx context.Context, method, path string, in, out any) error {
	var body io.Reader
	if in != nil {
		b, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, g.base+path, body)
	if err != nil {
		return err
	}
	req.SetBasicAuth("API_KEY", g.key)
	req.Header.Set("Content-Type", "application/json")
	resp, err := g.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return errGarminKey
	}
	if resp.StatusCode/100 != 2 {
		return fmt.Errorf("Intervals.icu answered %d", resp.StatusCode)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

var errGarminKey = errors.New("Intervals.icu refused the API key")

// sync makes the rides in Intervals.icu equal to the plan, and remembers how that went.
func (g *garminSync) sync(ctx context.Context, now time.Time) error {
	ftp, sent, userID, err := g.reconcile(ctx, now)
	g.mu.Lock()
	defer g.mu.Unlock()
	if userID != 0 {
		g.userID = userID
	}
	if err != nil {
		g.problem = "Intervals.icu antwoordt niet. Coach probeert het straks opnieuw."
		if errors.Is(err, errGarminKey) {
			g.problem = "Intervals.icu weigert de sleutel van Coach."
		}
		return err
	}
	g.ftp, g.sent, g.syncedAt, g.problem = ftp, sent, now, ""
	return nil
}

func (g *garminSync) reconcile(ctx context.Context, now time.Time) (ftp int, sent []uint, userID uint, err error) {
	from, to := now.Format("2006-01-02"), now.AddDate(0, 0, garminDays-1).Format("2006-01-02")
	// Without a sure answer about the plan nothing may be removed.
	userID, rides, err := g.plan(from, to)
	if err != nil {
		return 0, nil, 0, fmt.Errorf("read the plan: %w", err)
	}
	var athlete struct {
		SportSettings []struct {
			Types []string `json:"types"`
			FTP   *int     `json:"ftp"`
		} `json:"sportSettings"`
	}
	if err = g.call(ctx, "GET", "", nil, &athlete); err != nil {
		return 0, nil, userID, err
	}
	for _, s := range athlete.SportSettings {
		if slices.Contains(s.Types, "Ride") && s.FTP != nil {
			ftp = *s.FTP
		}
	}
	var events []icuEvent
	if err = g.call(ctx, "GET", "/events?category=WORKOUT&oldest="+from+"&newest="+to, nil, &events); err != nil {
		return 0, nil, userID, err
	}
	there := map[string]icuEvent{}
	var extra []icuEvent
	for _, e := range events {
		if !strings.HasPrefix(e.ExternalID, garminPrefix) {
			continue
		}
		if _, double := there[e.ExternalID]; double {
			extra = append(extra, e)
			continue
		}
		there[e.ExternalID] = e
	}
	for _, s := range rides {
		ride := rideFor(s)
		if ride == nil {
			continue
		}
		id := garminPrefix + strconv.Itoa(int(s.ID))
		old, exists := there[id]
		delete(there, id) // what stays in here is no longer planned
		if s.Completed {
			continue // done: leave it as it is
		}
		name := strings.TrimSpace(s.Title)
		if name == "" {
			name = "Rit"
		}
		want := icuEvent{ExternalID: id, Category: "WORKOUT", Type: "Ride", Start: s.Date.Format("2006-01-02") + "T00:00:00", Name: name, Description: ride.text()}
		switch {
		case !exists:
			err = g.call(ctx, "POST", "/events", want, nil)
		case !old.same(want):
			err = g.call(ctx, "PUT", "/events/"+strconv.Itoa(old.ID), want, nil)
		}
		if err != nil {
			return 0, nil, userID, err
		}
		sent = append(sent, s.ID)
	}
	for _, e := range there {
		extra = append(extra, e)
	}
	for _, e := range extra {
		if err = g.call(ctx, "DELETE", "/events/"+strconv.Itoa(e.ID), nil, nil); err != nil {
			return 0, nil, userID, err
		}
	}
	return ftp, sent, userID, nil
}

type garminStatus struct {
	Enabled  bool       `json:"enabled"`
	FTP      int        `json:"ftp,omitempty"`
	Sessions []uint     `json:"sessions"` // planned rides that are in Intervals.icu
	SyncedAt *time.Time `json:"synced_at,omitempty"`
	Problem  string     `json:"problem,omitempty"` // in Dutch, for the app
}

func (g *garminSync) status(userID uint) garminStatus {
	out := garminStatus{Sessions: []uint{}}
	if g == nil {
		return out
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.userID == 0 || g.userID != userID {
		return out
	}
	out.Enabled, out.FTP, out.Problem = true, g.ftp, g.problem
	out.Sessions = append(out.Sessions, g.sent...)
	if !g.syncedAt.IsZero() {
		at := g.syncedAt
		out.SyncedAt = &at
	}
	return out
}

// GetGarmin tells which planned rides went to Garmin, and the FTP for the watts.
func GetGarmin(w http.ResponseWriter, r *http.Request) {
	respondJSON(w, http.StatusOK, garmin.status(GetCurrentUser(r).ID))
}

// AfterSave and AfterDelete catch every way in which the plan changes: the app, the website, the assistant and event plans.
func (s *PlannedSession) AfterSave(_ *gorm.DB) error {
	planChanged()
	return nil
}

func (s *PlannedSession) AfterDelete(_ *gorm.DB) error {
	planChanged()
	return nil
}
