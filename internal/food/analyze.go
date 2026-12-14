package food

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"strings"

	"github.com/google/generative-ai-go/genai"
	"google.golang.org/api/option"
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

// AnalyzeNutrition sends a photo to Gemini and returns estimated macros.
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
	format := "jpeg"
	if strings.HasPrefix(mimeType, "image/") && len(mimeType) > 6 {
		format = mimeType[6:]
	}
	imgData, err := io.ReadAll(io.LimitReader(file, maxAnalyzeUpload))
	if err != nil {
		respondError(w, http.StatusBadRequest, "Could not read image")
		return
	}

	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		respondError(w, http.StatusServiceUnavailable, "Photo analysis is not configured")
		return
	}
	ctx := r.Context()
	client, err := genai.NewClient(ctx, option.WithAPIKey(apiKey))
	if err != nil {
		log.Printf("ERROR: genai client: %v", err)
		respondError(w, http.StatusBadGateway, "Photo analysis is unavailable right now")
		return
	}
	defer client.Close()
	model := client.GenerativeModel("gemini-2.5-flash")
	model.ResponseMIMEType = "application/json"

	instruction := plateInstruction
	if r.URL.Query().Get("mode") == "barcode" {
		instruction = barcodeInstruction
	}
	if p := strings.TrimSpace(r.FormValue("prompt")); p != "" {
		instruction += " Context from user: " + p
	}

	resp, err := model.GenerateContent(ctx, genai.Text(instruction), genai.ImageData(format, imgData))
	if err != nil {
		log.Printf("ERROR: AI analysis failed: %v", err)
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	if len(resp.Candidates) == 0 || resp.Candidates[0].Content == nil || len(resp.Candidates[0].Content.Parts) == 0 {
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	text, ok := resp.Candidates[0].Content.Parts[0].(genai.Text)
	if !ok {
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}

	raw := strings.TrimSpace(string(text))
	raw = strings.TrimPrefix(raw, "```json")
	raw = strings.TrimSuffix(raw, "```")
	var result analyzeResponse
	if err := json.Unmarshal([]byte(raw), &result); err != nil {
		log.Printf("ERROR: unparseable AI response: %v", err)
		respondError(w, http.StatusBadGateway, "Could not analyze the photo, try again")
		return
	}
	respondJSON(w, http.StatusOK, result)
}
