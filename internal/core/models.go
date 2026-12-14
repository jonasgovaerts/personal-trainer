package core

import "time"

// User is the account and body profile. Core owns the users table; food and coach
// only ever see the user's ID (carried in the session cookie).
type User struct {
	ID               uint      `json:"id" gorm:"primarykey"`
	Username         string    `json:"username" gorm:"unique;not null;size:50"`
	Name             string    `json:"name" gorm:"size:100"`
	Gender           string    `json:"gender" gorm:"size:20"`
	BirthDate        string    `json:"birth_date" gorm:"size:20"`
	Height           float64   `json:"height"`
	CurrentWeight    float64   `json:"current_weight"`
	TargetWeight     float64   `json:"target_weight"`
	ActivityLevel    string    `json:"activity_level" gorm:"size:20"`
	GoalCalories     int       `json:"goal_calories"`
	GoalProtein      int       `json:"goal_protein"`
	GoalCarbs        int       `json:"goal_carbs"`
	GoalFat          int       `json:"goal_fat"`
	GoalWaterML      int       `json:"goal_water_ml"`
	HealthAPIKey     string    `json:"health_api_key,omitempty" gorm:"index;size:80"`
	HockeyPosition   string    `json:"hockey_position" gorm:"size:50"`
	LastWeightUpdate time.Time `json:"last_weight_update"`
	CreatedAt        time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// HealthActivity is a workout/activity imported from Apple Health (via Health Auto Export).
type HealthActivity struct {
	ID               uint      `json:"id" gorm:"primarykey"`
	UserID           uint      `json:"user_id" gorm:"index"`
	ExternalID       string    `json:"external_id" gorm:"index;size:120"`
	Name             string    `json:"name" gorm:"size:100"`
	Start            time.Time `json:"start"`
	End              time.Time `json:"end"`
	DurationSec      int       `json:"duration_sec"`
	ActiveEnergyKcal float64   `json:"active_energy_kcal"`
	TotalEnergyKcal  float64   `json:"total_energy_kcal"`
	DistanceKM       float64   `json:"distance_km"`
	AvgHeartRate     int       `json:"avg_heart_rate"`
	MaxHeartRate     int       `json:"max_heart_rate"`
	StepCount        int       `json:"step_count"`
	CreatedAt        time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// HealthMetric is a daily aggregated Apple Health metric (e.g. heart rate, active energy, steps).
type HealthMetric struct {
	ID     uint      `json:"id" gorm:"primarykey"`
	UserID uint      `json:"user_id" gorm:"index"`
	Name   string    `json:"name" gorm:"index;size:60"`
	Date   time.Time `json:"date" gorm:"index"`
	Min    float64   `json:"min"`
	Max    float64   `json:"max"`
	Avg    float64   `json:"avg"`
	Qty    float64   `json:"qty"`
	Units  string    `json:"units" gorm:"size:30"`
}

// ProgressPhoto is a user progress photo stored in object storage (S3/MinIO).
type ProgressPhoto struct {
	ID        uint      `json:"id" gorm:"primarykey"`
	UserID    uint      `json:"user_id" gorm:"index"`
	ObjectKey string    `json:"-" gorm:"size:255"`
	URL       string    `json:"url" gorm:"-"` // populated at read time with a presigned URL
	Note      string    `json:"note" gorm:"size:255"`
	TakenAt   time.Time `json:"taken_at"`
	CreatedAt time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// BodyMeasurement is a snapshot of body measurements in cm (weight in kg).
type BodyMeasurement struct {
	ID        uint      `json:"id" gorm:"primarykey"`
	UserID    uint      `json:"user_id" gorm:"index"`
	WeightKG  float64   `json:"weight_kg"`
	Chest     float64   `json:"chest"`
	Waist     float64   `json:"waist"`
	Hips      float64   `json:"hips"`
	Bicep     float64   `json:"bicep"`
	Thigh     float64   `json:"thigh"`
	Calf      float64   `json:"calf"`
	Neck      float64   `json:"neck"`
	Timestamp time.Time `json:"timestamp" gorm:"default:CURRENT_TIMESTAMP"`
}

// Models lists the tables core migrates.
var Models = []interface{}{&User{}, &BodyMeasurement{}, &ProgressPhoto{}, &HealthActivity{}, &HealthMetric{}}
