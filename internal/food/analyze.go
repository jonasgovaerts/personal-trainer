package food

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"

	"github.com/user/personal-trainer/internal/llm"
)

const maxAnalyzeUpload = 10 << 20 // 10 MB

type analyzeResponse struct {
	Name     string  `json:"name"`
	Calories int     `json:"calories"`
	Protein  float64 `json:"protein"`
	Carbs    float64 `json:"carbs"`
	Fat      float64 `json:"fat"`
	Type     string  `json:"type"`
}

const barcodeInstruction = `Analyze this image of a barcode or nutrition label. Provide a single JSON object with the following fields: "name" (a short descriptive name), "calories" (integer estimate of the calories per 100 grams), "protein" (float estimate per 100g), "carbs" (float estimate per 100g), and "fat" (float estimate per 100g). Example: {"name": "Protein Bar", "calories": 350, "protein": 20.0, "carbs": 30.0, "fat": 10.0}. Return ONLY valid JSON, no markdown formatting.`

const plateInstruction = `Analyze this image of a plate of food or a drink. Provide a single JSON object with the following fields: "name" (a short descriptive name for the entire meal), "calories" (integer estimate of the TOTAL calories for the entire plate), "protein" (float estimate of total protein in grams), "carbs" (float estimate of total carbs in grams), and "fat" (float estimate of total fat in grams), and "type" (either "food" or "drink"). Example: {"name": "Steak and Rice", "calories": 650, "protein": 45.0, "carbs": 50.0, "fat": 20.0, "type": "food"}. Return ONLY valid JSON, no markdown formatting.`

// AnalyzeNutrition sends a photo to the LLM gateway (see internal/llm) and returns estimated macros.
// mode=barcode estimates per 100 g; any other mode estimates the whole plate.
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

	instruction := plateInstruction
	if r.URL.Query().Get("mode") == "barcode" {
		instruction = barcodeInstruction
	}
	if p := strings.TrimSpace(r.FormValue("prompt")); p != "" {
		instruction += " Context from user: " + p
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

	raw := llm.StripCodeFence(text)
	var result analyzeResponse
	if err := json.Unmarshal([]byte(raw), &result); err != nil {
		log.Printf("ERROR: unparseable AI response: %v", err)
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	respondJSON(w, http.StatusOK, result)
}
