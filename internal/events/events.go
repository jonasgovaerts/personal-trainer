// Package events sends Personal Coach events to the JG Hub event bus (Redpanda, Kafka API) as CloudEvents with
// the hub's "context" extension. Sending is optional (no KAFKA_BROKERS = no events), asynchronous (a request never
// waits for the broker) and limited to one user (EVENT_USERNAME, default jonas): nobody else's data goes to the bus.
package events

import (
	"context"
	"encoding/json"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"
	"gorm.io/gorm"
)

// Topic of all coach and food events on the hub bus.
const Topic = "coach"

// Event is the CloudEvents envelope used by JG Hub.
type Event struct {
	SpecVersion     string         `json:"specversion"`
	ID              string         `json:"id"`
	Source          string         `json:"source"`
	Type            string         `json:"type"`
	Time            time.Time      `json:"time"`
	Subject         string         `json:"subject,omitempty"`
	DataContentType string         `json:"datacontenttype"`
	Context         string         `json:"context"`
	Data            map[string]any `json:"data"`
}

// Sender delivers one encoded event.
type Sender interface {
	Send(key string, value []byte)
}

// Emitter builds events for the one allowed user.
type Emitter struct {
	Source   string // e.g. personal-trainer/coach
	Sender   Sender // nil = off
	Username string
	DB       *gorm.DB
	// Lookup finds the id of Username; nil uses the users table in DB.
	Lookup func(username string) (uint, error)

	mu     sync.Mutex
	userID uint
	known  bool
}

var defaultEmitter *Emitter

// Init sets up the package emitter for a service. Without KAFKA_BROKERS it stays off.
func Init(service string, db *gorm.DB) {
	brokers := strings.TrimSpace(os.Getenv("KAFKA_BROKERS"))
	e := &Emitter{Source: "personal-trainer/" + service, DB: db, Username: envOr("EVENT_USERNAME", "jonas")}
	if brokers != "" {
		cl, err := kgo.NewClient(kgo.SeedBrokers(strings.Split(brokers, ",")...), kgo.DefaultProduceTopic(Topic),
			kgo.ProduceRequestTimeout(10*time.Second), kgo.RecordDeliveryTimeout(30*time.Second))
		if err != nil {
			log.Printf("WARN: events off: %v", err)
		} else {
			e.Sender = kafkaSender{cl}
			log.Printf("INFO: events to %s (topic %s, user %s)", brokers, Topic, e.Username)
		}
	}
	defaultEmitter = e
}

// SetDefault replaces the package emitter (tests).
func SetDefault(e *Emitter) { defaultEmitter = e }

// Default returns the package emitter (an inactive one before Init).
func Default() *Emitter {
	if defaultEmitter == nil {
		return &Emitter{}
	}
	return defaultEmitter
}

type kafkaSender struct{ cl *kgo.Client }

func (k kafkaSender) Send(key string, value []byte) {
	k.cl.Produce(context.Background(), &kgo.Record{Key: []byte(key), Value: value}, func(_ *kgo.Record, err error) {
		if err != nil {
			log.Printf("WARN: event not delivered: %v", err)
		}
	})
}

func envOr(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

// allowed reports whether events of this user may go to the bus.
func (e *Emitter) allowed(userID uint) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	if !e.known {
		lookup := e.Lookup
		if lookup == nil {
			if e.DB == nil {
				return false
			}
			lookup = func(u string) (uint, error) {
				var id uint
				err := e.DB.Raw(`SELECT id FROM users WHERE username = ?`, u).Scan(&id).Error
				return id, err
			}
		}
		id, err := lookup(e.Username)
		if err != nil {
			return false // try again next time
		}
		e.userID, e.known = id, id != 0
	}
	return e.known && userID == e.userID
}

// Emit sends one event for a user; it does nothing when sending is off or the user is not the allowed one.
func (e *Emitter) Emit(userID uint, typ, subject string, data map[string]any) {
	if e == nil || e.Sender == nil || !e.allowed(userID) {
		return
	}
	ev := Event{SpecVersion: "1.0", ID: uuid.NewString(), Source: e.Source, Type: typ, Time: time.Now().UTC(),
		Subject: subject, DataContentType: "application/json", Context: "private", Data: data}
	b, err := json.Marshal(ev)
	if err != nil {
		return
	}
	e.Sender.Send(subject, b)
}
