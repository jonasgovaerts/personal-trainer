package coach

import "time"

// Read-only views of tables owned by the other services. The MCP endpoint
// reads them directly; they must never be added to Models (coach must not
// migrate them).

// mcpUser mirrors core's User row (internal/core/models.go).
type mcpUser struct {
	ID            uint
	Username      string
	Name          string
	Gender        string
	BirthDate     string
	Height        float64
	CurrentWeight float64
	TargetWeight  float64
	GoalCalories  int
	GoalProtein   int
	GoalCarbs     int
	GoalFat       int
	GoalWaterML   int
	PrimarySport  string
}

func (mcpUser) TableName() string { return "users" }

// mcpNutritionLog mirrors food's NutritionLog (internal/food/models.go).
type mcpNutritionLog struct {
	UserID    uint
	Name      string
	Calories  int
	Protein   float64
	Carbs     float64
	Fat       float64
	Meal      string
	Timestamp time.Time
}

func (mcpNutritionLog) TableName() string { return "nutrition_logs" }

// mcpHealthActivity mirrors core's HealthActivity (internal/core/models.go).
type mcpHealthActivity struct {
	ID               uint
	UserID           uint
	Name             string
	Start            time.Time
	DurationSec      int
	ActiveEnergyKcal float64
	DistanceKM       float64
	AvgHeartRate     int
	MaxHeartRate     int
}

func (mcpHealthActivity) TableName() string { return "health_activities" }

// metValues is the MET cost per sport and intensity.
var metValues = map[string]map[string]float64{
	"running":    {"easy": 7, "moderate": 9.8, "hard": 11.5, "race": 12.5},
	"cycling":    {"easy": 5.5, "moderate": 7.5, "hard": 10, "race": 12},
	"multisport": {"easy": 6.5, "moderate": 8.5, "hard": 10.5, "race": 12},
	"hockey":     {"easy": 6, "moderate": 8, "hard": 9, "race": 10},
	"strength":   {"easy": 5, "moderate": 5, "hard": 5, "race": 5},
	"mobility":   {"easy": 2.5, "moderate": 2.5, "hard": 2.5, "race": 2.5},
	"rest":       {"easy": 0, "moderate": 0, "hard": 0, "race": 0},
}

// normalizeIntensity treats an empty intensity as "moderate".
func normalizeIntensity(intensity string) string {
	if intensity == "" {
		return "moderate"
	}
	return intensity
}

// estimateKcal estimates the active energy cost of a session in kcal:
// MET * weight kg * minutes / 60, rounded. An empty intensity is moderate;
// an unknown sport costs 0; a zero weight falls back to 75 kg.
func estimateKcal(sport, intensity string, durationMin int, weightKG float64) int {
	if durationMin <= 0 {
		return 0
	}
	if weightKG <= 0 {
		weightKG = 75
	}
	intensity = normalizeIntensity(intensity)
	met, ok := metValues[sport][intensity]
	if !ok {
		return 0
	}
	return int(met*weightKG*float64(durationMin)/60 + 0.5)
}
