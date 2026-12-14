package food

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"math"
	"net/http"
	"strings"

	"github.com/user/personal-trainer/internal/llm"
)

const maxAnalyzeUpload = 10 << 20 // 10 MB

// plateResponse is an estimate of the whole photographed meal (totals).
type plateResponse struct {
	Name     string  `json:"name"`
	Calories float64 `json:"calories"`
	Protein  float64 `json:"protein"`
	Carbs    float64 `json:"carbs"`
	Fat      float64 `json:"fat"`
	Fiber    float64 `json:"fiber"`
	Type     string  `json:"type"`
	Basis    string  `json:"basis"`
}

// labelResponse holds the values read off a nutrition label, per 100 g/ml.
// Missing lists fields that weren't legible; they are 0.
type labelResponse struct {
	Name     string   `json:"name"`
	Brand    string   `json:"brand,omitempty"`
	Calories float64  `json:"calories"`
	Protein  float64  `json:"protein"`
	Carbs    float64  `json:"carbs"`
	Fat      float64  `json:"fat"`
	Fiber    float64  `json:"fiber"`
	Type     string   `json:"type"`
	Basis    string   `json:"basis"`
	Missing  []string `json:"missing"`
}

// optNum is a number the model may leave null or unreadable; OK is false then,
// so an illegible value is told apart from a printed 0.
type optNum struct {
	V  float64
	OK bool
}

func (n *optNum) UnmarshalJSON(b []byte) error {
	if v, ok := toFloat(json.RawMessage(b)); ok && v >= 0 {
		*n = optNum{V: v, OK: true}
	}
	return nil
}

// labelRead is what the model is asked to transcribe.
type labelRead struct {
	HasTable    *bool  `json:"has_nutrition_table"`
	Name        string `json:"name"`
	Brand       string `json:"brand"`
	Per         string `json:"per"` // "100g", "100ml" or "serving"
	ServingSize optNum `json:"serving_size"`
	EnergyKcal  optNum `json:"energy_kcal"`
	EnergyKJ    optNum `json:"energy_kj"`
	Protein     optNum `json:"protein"`
	Carbs       optNum `json:"carbohydrates"`
	Fat         optNum `json:"fat"`
	Fiber       optNum `json:"fiber"`
	Type        string `json:"type"`
}

type plateRead struct {
	Name     string    `json:"name"`
	Calories flexFloat `json:"calories"`
	Protein  flexFloat `json:"protein"`
	Carbs    flexFloat `json:"carbs"`
	Fat      flexFloat `json:"fat"`
	Fiber    flexFloat `json:"fiber"`
	Type     string    `json:"type"`
}

const labelInstruction = `You are reading a printed nutrition facts table in this photo. TRANSCRIBE the numbers exactly as printed; never estimate, guess or calculate values that are not printed.
Use the "per 100 g" or "per 100 ml" column. Only if the label has no per-100 column, use the per-portion column and give the portion size in grams or millilitres.
Return a single JSON object with these fields:
"has_nutrition_table" (boolean: false if no nutrition table is visible or readable),
"name" (short product name if visible, else a short description),
"brand" (brand if visible, else ""),
"per" ("100g", "100ml" or "serving"),
"serving_size" (number of grams/ml of the portion when per is "serving", else null),
"energy_kcal" (number as printed in kcal, or null if not printed or not legible),
"energy_kj" (number as printed in kJ, or null),
"protein", "carbohydrates", "fat", "fiber" (grams as printed, or null if not printed or not legible; use the total carbohydrates line, not sugars),
"type" ("drink" for beverages, else "food").
Example: {"has_nutrition_table": true, "name": "Greek yoghurt", "brand": "Fage", "per": "100g", "serving_size": null, "energy_kcal": 97, "energy_kj": 406, "protein": 9.0, "carbohydrates": 3.0, "fat": 5.0, "fiber": null, "type": "food"}.
Return ONLY valid JSON, no markdown formatting.`

const plateInstruction = `Analyze this image of a plate of food or a drink. Provide a single JSON object with the following fields: "name" (a short descriptive name for the entire meal), "calories" (integer estimate of the TOTAL calories for the entire plate), "protein" (float estimate of total protein in grams), "carbs" (float estimate of total carbs in grams), "fat" (float estimate of total fat in grams), "fiber" (float estimate of total fiber in grams) and "type" (either "food" or "drink"). Example: {"name": "Steak and Rice", "calories": 650, "protein": 45.0, "carbs": 50.0, "fat": 20.0, "fiber": 3.0, "type": "food"}. Return ONLY valid JSON, no markdown formatting.`

// errNoLabel means the photo has no legible nutrition table.
var errNoLabel = errors.New("no nutrition label")

// labelFromRead turns the model's transcription into per-100 values. kJ is only
// converted when kcal isn't printed; nothing else is derived or estimated.
func labelFromRead(in labelRead) (labelResponse, error) {
	// An explicit "no table" wins; if the flag is missing, the values decide below.
	if in.HasTable != nil && !*in.HasTable {
		return labelResponse{}, errNoLabel
	}
	scale := 1.0
	if strings.EqualFold(strings.TrimSpace(in.Per), "serving") {
		if !in.ServingSize.OK || in.ServingSize.V <= 0 {
			return labelResponse{}, errNoLabel
		}
		scale = 100 / in.ServingSize.V
	}
	out := labelResponse{
		Name:    clip(firstNonEmpty(in.Name, "Product"), 200),
		Brand:   clip(strings.TrimSpace(in.Brand), 100),
		Type:    productType(in.Type),
		Basis:   "per100",
		Missing: []string{},
	}
	val := func(field string, v optNum, dst *float64) {
		if !v.OK {
			out.Missing = append(out.Missing, field)
			return
		}
		*dst = round1(v.V * scale)
	}
	switch {
	case in.EnergyKcal.OK:
		out.Calories = round1(in.EnergyKcal.V * scale)
	case in.EnergyKJ.OK:
		out.Calories = round1(in.EnergyKJ.V / 4.184 * scale)
	default:
		out.Missing = append(out.Missing, "calories")
	}
	val("protein", in.Protein, &out.Protein)
	val("carbs", in.Carbs, &out.Carbs)
	val("fat", in.Fat, &out.Fat)
	val("fiber", in.Fiber, &out.Fiber)
	if len(out.Missing) == 5 {
		return labelResponse{}, errNoLabel // a "table" with nothing legible
	}
	return out, nil
}

// AnalyzeNutrition sends a photo to the LLM gateway (see internal/llm) and returns estimated macros.
// mode=label (alias: barcode) transcribes a nutrition label per 100 g/ml; any
// other mode estimates the whole plate.
//
// Security note: this processes a user-uploaded file. It is size-limited, must
// declare an image content type, is never written to disk and is only forwarded
// to the model.
func AnalyzeNutrition(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxAnalyzeUpload+1<<20)
	if err := r.ParseMultipartForm(maxAnalyzeUpload); err != nil {
		respondError(w, http.StatusBadRequest, "File too large or invalid form")
		return
	}
	file, header, err := r.FormFile("image")
	if err != nil {
		respondError(w, http.StatusBadRequest, "Image is required")
		return
	}
	defer file.Close()

	mimeType := header.Header.Get("Content-Type")
	if mimeType != "" && !strings.HasPrefix(mimeType, "image/") {
		respondError(w, http.StatusBadRequest, "File must be an image")
		return
	}
	if !strings.HasPrefix(mimeType, "image/") || len(mimeType) <= 6 {
		mimeType = "image/jpeg"
	}
	imgData, err := io.ReadAll(io.LimitReader(file, maxAnalyzeUpload))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Could not read image")
		return
	}

	if !llm.Configured() {
		respondError(w, http.StatusServiceUnavailable, "Photo analysis is not configured")
		return
	}

	mode := r.URL.Query().Get("mode")
	isLabel := mode == "label" || mode == "barcode"
	instruction := plateInstruction
	if isLabel {
		instruction = labelInstruction
	}
	if p := strings.TrimSpace(r.FormValue("prompt")); p != "" {
		instruction += " Context from user: " + clip(p, 500)
	}

	text, err := llm.Complete(r.Context(), llm.Request{
		Parts: []llm.Part{llm.Text(instruction), llm.Image(mimeType, imgData)},
		JSON:  true,
	})
	if err != nil {
		log.Printf("ERROR: AI analysis failed: %v", err)
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	raw := []byte(llm.StripCodeFence(text))

	if isLabel {
		var read labelRead
		if err := json.Unmarshal(raw, &read); err != nil {
			log.Printf("ERROR: unparseable AI label response: %v", err)
			respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
			return
		}
		out, err := labelFromRead(read)
		if err != nil {
			respondError(w, http.StatusUnprocessableEntity, "Could not read a nutrition label in the photo")
			return
		}
		respondJSON(w, http.StatusOK, out)
		return
	}

	var plate plateRead
	if err := json.Unmarshal(raw, &plate); err != nil {
		log.Printf("ERROR: unparseable AI response: %v", err)
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	respondJSON(w, http.StatusOK, plateResponse{
		Name:     clip(firstNonEmpty(plate.Name, "Meal"), 200),
		Calories: math.Round(math.Max(0, float64(plate.Calories))),
		Protein:  round1(math.Max(0, float64(plate.Protein))),
		Carbs:    round1(math.Max(0, float64(plate.Carbs))),
		Fat:      round1(math.Max(0, float64(plate.Fat))),
		Fiber:    round1(math.Max(0, float64(plate.Fiber))),
		Type:     productType(plate.Type),
		Basis:    "serving",
	})
}
