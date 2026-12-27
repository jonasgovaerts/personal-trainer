package coach

import "time"

// Exercise sources.
const (
	SourceSport   = "sport"   // hand-written running/cycling set
	SourceLibrary = "library" // hasaneyldrm/exercises-dataset
	SourceCustom  = "custom"  // created by a user
)

// Equipment is a type of gear. Key is a stable identifier the UI translates.
type Equipment struct {
	ID   uint   `json:"id" gorm:"primarykey"`
	Key  string `json:"key" gorm:"size:30;index"`
	Name string `json:"name" gorm:"unique;not null;size:50"`
}

// UserEquipment is the gear a user owns. It reuses the monolith's join table.
type UserEquipment struct {
	UserID      uint `gorm:"primaryKey"`
	EquipmentID uint `gorm:"primaryKey"`
}

func (UserEquipment) TableName() string { return "user_equipment" }

// exerciseEquipment is the many2many join table of Exercise.Equipment, used for
// bulk inserts during seeding.
type exerciseEquipment struct {
	ExerciseID  uint `gorm:"primaryKey"`
	EquipmentID uint `gorm:"primaryKey"`
}

func (exerciseEquipment) TableName() string { return "exercise_equipment" }

// Exercise is one movement. UserID is nil for global exercises (sport + library)
// and set for a user's custom exercises.
type Exercise struct {
	ID               uint        `json:"id" gorm:"primarykey"`
	UserID           *uint       `json:"user_id,omitempty" gorm:"index"`
	Source           string      `json:"source" gorm:"size:20;index"`
	ExternalID       string      `json:"external_id,omitempty" gorm:"size:10;index"`
	Name             string      `json:"name" gorm:"not null;size:150"`
	Description      string      `json:"description" gorm:"type:text"`
	SportBenefit     string      `json:"sport_benefit" gorm:"type:text"`
	BodyPart         string      `json:"body_part" gorm:"size:30;index"`
	Target           string      `json:"target" gorm:"size:50"`
	SecondaryMuscles []string    `json:"secondary_muscles" gorm:"serializer:json;type:text"`
	Steps            []string    `json:"steps,omitempty" gorm:"serializer:json;type:text"`
	VideoURL         string      `json:"video_url" gorm:"size:255"`
	ImageURL         string      `json:"image_url" gorm:"size:255"`
	Equipment        []Equipment `json:"equipment,omitempty" gorm:"many2many:exercise_equipment;"`
}

// WorkoutRoutine is a reusable, editable workout template owned by a user.
type WorkoutRoutine struct {
	ID        uint              `json:"id" gorm:"primarykey"`
	UserID    uint              `json:"user_id" gorm:"index"`
	Name      string            `json:"name" gorm:"not null;size:100"`
	Exercises []RoutineExercise `json:"exercises" gorm:"foreignKey:RoutineID;constraint:OnDelete:CASCADE"`
	CreatedAt time.Time         `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// RoutineExercise is one entry in a routine. Reps is free-form to allow "8-10".
type RoutineExercise struct {
	ID         uint     `json:"id" gorm:"primarykey"`
	RoutineID  uint     `json:"routine_id" gorm:"index"`
	ExerciseID uint     `json:"exercise_id"`
	Exercise   Exercise `json:"exercise" gorm:"foreignKey:ExerciseID"`
	Position   int      `json:"position"`
	Sets       int      `json:"sets"`
	Reps       string   `json:"reps" gorm:"size:50"`
	Rest       string   `json:"rest" gorm:"size:50"`
}

// Workout is a training session.
type Workout struct {
	ID             uint         `json:"id" gorm:"primarykey"`
	UserID         uint         `json:"user_id"`
	Date           time.Time    `json:"date" gorm:"type:date;default:CURRENT_DATE"`
	Notes          string       `json:"notes" gorm:"type:text"`
	CaloriesBurned int          `json:"calories_burned"`
	Logs           []WorkoutLog `json:"logs" gorm:"foreignKey:WorkoutID"`
}

// WorkoutLog is a logged set within a workout.
type WorkoutLog struct {
	ID         uint     `json:"id" gorm:"primarykey"`
	WorkoutID  uint     `json:"workout_id"`
	ExerciseID uint     `json:"exercise_id"`
	Exercise   Exercise `json:"exercise" gorm:"foreignKey:ExerciseID"`
	Sets       int      `json:"sets" gorm:"not null"`
	Reps       int      `json:"reps" gorm:"not null"`
	WeightKG   float64  `json:"weight_kg" gorm:"type:decimal(5,2)"`
	Completed  bool     `json:"completed" gorm:"default:false"`
}

// PlannedSession is a training session planned for a date: a run, a ride,
// strength, mobility or rest. RoutineID optionally links a strength routine.
// EstimatedKcal is computed on read (MET * weight * duration), never stored.
type PlannedSession struct {
	ID            uint      `json:"id" gorm:"primarykey"`
	UserID        uint      `json:"user_id" gorm:"index"`
	Date          time.Time `json:"date" gorm:"type:date;index"`
	Sport         string    `json:"sport" gorm:"size:20"` // running, cycling, strength, mobility, hockey, choice, rest
	Title         string    `json:"title" gorm:"size:100"`
	DurationMin   int       `json:"duration_min"`
	DistanceKM    float64   `json:"distance_km"`
	Intensity     string    `json:"intensity" gorm:"size:20"` // easy, moderate, hard, race
	Notes         string    `json:"notes" gorm:"type:text"`
	RoutineID     *uint     `json:"routine_id,omitempty"`
	Run           *runSpec  `json:"run,omitempty" gorm:"serializer:json;type:text"`  // the steps of a run, when known
	Ride          *rideSpec `json:"ride,omitempty" gorm:"serializer:json;type:text"` // the steps of a ride, when known
	Completed     bool      `json:"completed"`
	CreatedAt     time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
	EventID       *uint     `json:"event_id,omitempty" gorm:"index"` // set for sessions of a generated event plan
	EstimatedKcal int       `json:"estimated_kcal" gorm:"-"`
}

// TrainingEvent is a race or ride the user trains for (e.g. a 10 km run or a
// 150 km sportive). A generated plan links its sessions to it via EventID.
type TrainingEvent struct {
	ID         uint      `json:"id" gorm:"primarykey"`
	UserID     uint      `json:"user_id" gorm:"index"`
	Name       string    `json:"name" gorm:"size:100"`
	Date       time.Time `json:"date" gorm:"type:date;index"`
	Sport      string    `json:"sport" gorm:"size:20"` // running, cycling, multisport or hockey (a season)
	DistanceKM float64   `json:"distance_km"`
	Goal       string    `json:"goal" gorm:"size:200"`
	CreatedAt  time.Time `json:"created_at" gorm:"default:CURRENT_TIMESTAMP"`
}

// Meta is a small key/value table for coach bookkeeping (e.g. the seeded library hash).
type Meta struct {
	Key   string `gorm:"primaryKey;size:50"`
	Value string `gorm:"size:200"`
}

func (Meta) TableName() string { return "coach_meta" }

// Models lists the tables coach migrates.
var Models = []interface{}{
	&Equipment{}, &UserEquipment{}, &Exercise{}, &WorkoutRoutine{}, &RoutineExercise{},
	&Workout{}, &WorkoutLog{}, &PlannedSession{}, &TrainingEvent{}, &Meta{},
}
