package coach

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"log"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// libraryJSON is the MIT-licensed text data of hasaneyldrm/exercises-dataset,
// converted by scripts/import_exercises.py (see dataset/LICENSE).
//
//go:embed dataset/exercises.json
var libraryJSON []byte

type libraryRecord struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	BodyPart  string   `json:"body_part"`
	Equipment string   `json:"equipment"`
	Target    string   `json:"target"`
	Secondary []string `json:"secondary"`
	Steps     []string `json:"steps"`
}

// equipmentSeed defines every equipment row. Existing rows are matched on Name
// (the monolith seeded Dutch names) and get their Key filled in.
var equipmentSeed = []Equipment{
	{Key: "bodyweight", Name: "Lichaamsgewicht"},
	{Key: "dumbbell", Name: "Halters (Dumbbells)"},
	{Key: "barbell", Name: "Halterstang (Barbell)"},
	{Key: "band", Name: "Weerstandsbanden"},
	{Key: "kettlebell", Name: "Kettlebells"},
	{Key: "pullup_bar", Name: "Optrekstang"},
	{Key: "stability_ball", Name: "Fitnessbal (Swiss Ball)"},
	{Key: "medicine_ball", Name: "Medicijnbal"},
	{Key: "ez_bar", Name: "EZ-stang"},
	{Key: "trap_bar", Name: "Trap bar"},
	{Key: "cable", Name: "Kabelstation"},
	{Key: "smith", Name: "Smith machine"},
	{Key: "machine", Name: "Fitnesstoestellen"},
	{Key: "weighted", Name: "Gewichtsvest / schijven"},
	{Key: "assisted", Name: "Partner / assistentie"},
	{Key: "roller", Name: "Roller"},
	{Key: "rope", Name: "Touw"},
	{Key: "bosu", Name: "Bosu bal"},
	{Key: "cardio_machine", Name: "Cardiotoestel"},
	{Key: "strongman", Name: "Sledgehammer & band"},
}

// libraryEquipment maps the dataset's equipment strings onto equipment keys.
var libraryEquipment = map[string]string{
	"body weight":          "bodyweight",
	"dumbbell":             "dumbbell",
	"barbell":              "barbell",
	"olympic barbell":      "barbell",
	"ez barbell":           "ez_bar",
	"trap bar":             "trap_bar",
	"band":                 "band",
	"resistance band":      "band",
	"kettlebell":           "kettlebell",
	"stability ball":       "stability_ball",
	"medicine ball":        "medicine_ball",
	"cable":                "cable",
	"smith machine":        "smith",
	"leverage machine":     "machine",
	"sled machine":         "machine",
	"weighted":             "weighted",
	"assisted":             "assisted",
	"roller":               "roller",
	"wheel roller":         "roller",
	"rope":                 "rope",
	"bosu ball":            "bosu",
	"upper body ergometer": "cardio_machine",
	"skierg machine":       "cardio_machine",
	"stationary bike":      "cardio_machine",
	"elliptical machine":   "cardio_machine",
	"stepmill machine":     "cardio_machine",
	"hammer":               "strongman",
	"tire":                 "strongman",
}

// hockeyAnatomy gives the hand-written exercises the same body part / target
// vocabulary as the library so they filter together.
var hockeyAnatomy = map[string][2]string{
	"Bulgarian Split Squats":             {"upper legs", "quads"},
	"Medicine Ball Rotational Throws":    {"waist", "abs"},
	"Skater Jumps":                       {"upper legs", "glutes"},
	"Cossack Squats":                     {"upper legs", "adductors"},
	"Pallof Press":                       {"waist", "abs"},
	"Goblet Squats":                      {"upper legs", "quads"},
	"Plank met Shoulder Taps":            {"waist", "abs"},
	"Single-Leg Romanian Deadlift (RDL)": {"upper legs", "hamstrings"},
	"Glute Bridges":                      {"upper legs", "glutes"},
	"Russian Twists":                     {"waist", "abs"},
	"Pull-ups":                           {"back", "lats"},
	"Dumbbell Rows":                      {"back", "upper back"},
	"Push-ups":                           {"chest", "pectorals"},
	"Lunges":                             {"upper legs", "quads"},
	"Bicep Curls":                        {"upper arms", "biceps"},
	"Deadbugs":                           {"waist", "abs"},
	"Burpees":                            {"cardio", "cardiovascular system"},
	"Overhead Press":                     {"shoulders", "delts"},
	"Jump Squats":                        {"upper legs", "quads"},
	"Calf Raises":                        {"lower legs", "calves"},
	"Tricep Dips":                        {"upper arms", "triceps"},
	"Leg Raises":                         {"waist", "abs"},
	"Plank":                              {"waist", "abs"},
	"Barbell Back Squat":                 {"upper legs", "quads"},
	"Kettlebell Swings":                  {"upper legs", "glutes"},
	"Barbell Deadlift":                   {"upper legs", "glutes"},
	"Dumbbell Bench Press":               {"chest", "pectorals"},
	"Barbell Bent Over Row":              {"back", "upper back"},
	"Kettlebell Clean & Press":           {"shoulders", "delts"},
}

// Seed creates/updates equipment, the hockey set and the exercise library.
func Seed(db *gorm.DB) {
	eq := seedEquipment(db)
	seedHockey(db, eq)
	seedLibrary(db, eq)
	// Rows from before the split have no source yet.
	db.Model(&Exercise{}).Where("user_id IS NOT NULL AND (source = '' OR source IS NULL)").Update("source", SourceCustom)
}

func seedEquipment(db *gorm.DB) map[string]Equipment {
	byKey := map[string]Equipment{}
	for _, want := range equipmentSeed {
		var row Equipment
		err := db.Where("key = ?", want.Key).First(&row).Error
		if err != nil {
			err = db.Where("name = ?", want.Name).First(&row).Error
		}
		if err != nil {
			row = want
			if err := db.Create(&row).Error; err != nil {
				log.Printf("WARN: seed equipment %s: %v", want.Key, err)
				continue
			}
		} else if row.Key != want.Key {
			row.Key = want.Key
			db.Save(&row)
		}
		byKey[want.Key] = row
	}
	return byKey
}

func seedHockey(db *gorm.DB, eq map[string]Equipment) {
	for _, ex := range hockeyExercises(eq) {
		ex.Source = SourceHockey
		if a, ok := hockeyAnatomy[ex.Name]; ok {
			ex.BodyPart, ex.Target = a[0], a[1]
		}
		var existing Exercise
		if err := db.Where("name = ? AND user_id IS NULL AND (source = ? OR source = '' OR source IS NULL)", ex.Name, SourceHockey).First(&existing).Error; err != nil {
			db.Create(&ex)
			continue
		}
		existing.Source = SourceHockey
		existing.Description = ex.Description
		existing.HockeyBenefit = ex.HockeyBenefit
		existing.VideoURL = ex.VideoURL
		existing.ImageURL = ex.ImageURL
		existing.BodyPart = ex.BodyPart
		existing.Target = ex.Target
		db.Save(&existing)
		db.Model(&existing).Association("Equipment").Replace(ex.Equipment)
	}
}

// seedLibrary upserts the 1,324 library exercises. It is skipped when the embedded
// file hasn't changed since the last successful run.
func seedLibrary(db *gorm.DB, eq map[string]Equipment) {
	sum := sha256.Sum256(libraryJSON)
	hash := hex.EncodeToString(sum[:])
	var meta Meta
	if db.Where("key = ?", "library_hash").First(&meta).Error == nil && meta.Value == hash {
		log.Println("INFO: exercise library up to date")
		return
	}

	var records []libraryRecord
	if err := json.Unmarshal(libraryJSON, &records); err != nil {
		log.Printf("ERROR: embedded exercise library is invalid: %v", err)
		return
	}

	var existing []Exercise
	db.Select("id", "external_id").Where("source = ?", SourceLibrary).Find(&existing)
	idByExt := map[string]uint{}
	for _, e := range existing {
		idByExt[e.ExternalID] = e.ID
	}

	err := db.Transaction(func(tx *gorm.DB) error {
		var joins []exerciseEquipment
		for _, rec := range records {
			key := libraryEquipment[rec.Equipment]
			if key == "" {
				key = "bodyweight"
			}
			ex := Exercise{
				ID:               idByExt[rec.ID],
				Source:           SourceLibrary,
				ExternalID:       rec.ID,
				Name:             rec.Name,
				BodyPart:         rec.BodyPart,
				Target:           rec.Target,
				SecondaryMuscles: rec.Secondary,
				Steps:            rec.Steps,
			}
			if err := tx.Omit("Equipment").Save(&ex).Error; err != nil {
				return err
			}
			joins = append(joins, exerciseEquipment{ExerciseID: ex.ID, EquipmentID: eq[key].ID})
		}
		ids := make([]uint, 0, len(joins))
		for _, j := range joins {
			ids = append(ids, j.ExerciseID)
		}
		if err := tx.Where("exercise_id IN ?", ids).Delete(&exerciseEquipment{}).Error; err != nil {
			return err
		}
		if err := tx.Clauses(clause.OnConflict{DoNothing: true}).CreateInBatches(joins, 500).Error; err != nil {
			return err
		}
		return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "key"}}, DoUpdates: clause.AssignmentColumns([]string{"value"})}).
			Create(&Meta{Key: "library_hash", Value: hash}).Error
	})
	if err != nil {
		log.Printf("ERROR: seeding exercise library: %v", err)
		return
	}
	log.Printf("INFO: exercise library seeded (%d exercises)", len(records))
}
