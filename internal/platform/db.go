// Package platform holds the plumbing shared by the core, food and coach services:
// database connection, JSON helpers, service URLs and the HTTP server bootstrap.
package platform

import (
	"fmt"
	"log"
	"os"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// Env returns the environment variable or a fallback when unset.
func Env(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// ConnectDB opens the PostgreSQL connection and auto-migrates the given models.
// All three services share one database; each one migrates only the tables it owns.
func ConnectDB(models ...interface{}) *gorm.DB {
	host := Env("DB_HOST", "localhost")
	port := Env("DB_PORT", "5432")
	dsn := fmt.Sprintf("host=%s user=%s password=%s dbname=%s port=%s sslmode=disable TimeZone=UTC",
		host, Env("DB_USER", "postgres"), Env("DB_PASSWORD", "postgres"), Env("DB_NAME", "personal_trainer"), port)

	// Retry for a while: after a node move or a fresh deploy Postgres is often
	// not accepting connections yet when the service starts.
	const attempts = 10
	var db *gorm.DB
	var err error
	for i := 1; i <= attempts; i++ {
		log.Printf("INFO: connecting to database at %s:%s (attempt %d/%d)", host, port, i, attempts)
		if db, err = gorm.Open(postgres.Open(dsn), &gorm.Config{}); err == nil {
			break
		}
		log.Printf("WARN: database not reachable: %v", err)
		if i < attempts {
			time.Sleep(2 * time.Second)
		}
	}
	if err != nil {
		log.Fatalf("FATAL: failed to connect to database after %d attempts: %v", attempts, err)
	}
	if err := db.AutoMigrate(models...); err != nil {
		log.Fatalf("FATAL: auto-migrate failed: %v", err)
	}
	log.Printf("INFO: database ready (%d models migrated)", len(models))
	return db
}
