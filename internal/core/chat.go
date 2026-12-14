package core

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/google/generative-ai-go/genai"
	"github.com/user/personal-trainer/internal/platform"
	"google.golang.org/api/option"
)

// urls is set by Routes; internal URLs let core reach food and coach inside the
// cluster without going back out through the ingress.
var urls platform.URLs

const maxChatUpload = 10 << 20 // 10 MB

type chatResponse struct {
	Reply          string `json:"reply"`
	BurnedCalories int    `json:"burned_calories,omitempty"`
	ActivityName   string `json:"activity_name,omitempty"`
}

// dailySummary mirrors the /api/summary/today payloads of food and coach.
type dailySummary struct {
	Calories int     `json:"calories"`
	Protein  float64 `json:"protein"`
	Carbs    float64 `json:"carbs"`
	Fat      float64 `json:"fat"`
	Items    []struct {
		Meal     string `json:"meal"`
		Name     string `json:"name"`
		Calories int    `json:"calories"`
	} `json:"items"`
	CaloriesBurned int      `json:"calories_burned"`
	Workouts       []string `json:"workouts"`
}

// peerURL returns the in-cluster URL for food/coach, falling back to the public one.
func peerURL(service string) string {
	switch service {
	case "food":
		return platform.Env("FOOD_INTERNAL_URL", urls.Food)
	default:
		return platform.Env("COACH_INTERNAL_URL", urls.Coach)
	}
}

// callPeer forwards the user's session cookie to another service. The target URL
// comes from configuration, never from the request.
func callPeer(r *http.Request, method, service, path string, body interface{}, out interface{}) error {
	var rdr io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return err
		}
		rdr = bytes.NewReader(b)
	}
	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(peerURL(service), "/")+path, rdr)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	for _, c := range r.Cookies() {
		if c.Name == "pt_session" {
			req.AddCookie(c)
		}
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("%s %s: status %d", service, path, resp.StatusCode)
	}
	if out != nil {
		return json.NewDecoder(resp.Body).Decode(out)
	}
	return nil
}

// progressContext builds the coach's view of today. Food and coach are optional:
// if one is down the chat still works with what it has.
func progressContext(r *http.Request, user User) string {
	today := time.Now().Format("2006-01-02")
	q := "/api/summary/today?date=" + today

	var food, coach dailySummary
	foodOK := callPeer(r, http.MethodGet, "food", q, nil, &food) == nil
	if !foodOK {
		log.Printf("WARN: chat context: food summary unavailable")
	}
	if err := callPeer(r, http.MethodGet, "coach", q, nil, &coach); err != nil {
		log.Printf("WARN: chat context: coach summary unavailable: %v", err)
	}

	burned := coach.CaloriesBurned
	var activities []HealthActivity
	DB.Where("user_id = ? AND DATE(start) = ?", user.ID, today).Find(&activities)
	for _, a := range activities {
		burned += int(a.ActiveEnergyKcal)
	}

	var b strings.Builder
	fmt.Fprintf(&b, "Today's date: %s. The user is an ice hockey player (position: %s).\n", today, user.HockeyPosition)
	fmt.Fprintf(&b, "Daily goals: %d kcal, protein %d g, carbs %d g, fat %d g.\n", user.GoalCalories, user.GoalProtein, user.GoalCarbs, user.GoalFat)
	if foodOK {
		net := food.Calories - burned
		if net < 0 {
			net = 0
		}
		fmt.Fprintf(&b, "Eaten today: %d kcal (P %.1f g, C %.1f g, F %.1f g). Burned: %d kcal. Net: %d kcal. Remaining: %d kcal.\n",
			food.Calories, food.Protein, food.Carbs, food.Fat, burned, net, user.GoalCalories-net)
		if len(food.Items) == 0 {
			b.WriteString("No food logged yet today.\n")
		}
		for _, it := range food.Items {
			fmt.Fprintf(&b, "- [%s] %s: %d kcal\n", it.Meal, it.Name, it.Calories)
		}
	} else {
		fmt.Fprintf(&b, "Burned today: %d kcal. Food log unavailable right now.\n", burned)
	}
	if len(coach.Workouts) > 0 {
		fmt.Fprintf(&b, "Trained today: %s.\n", strings.Join(coach.Workouts, "; "))
	}
	return b.String()
}

const chatMandate = "IMPORTANT MANDATE: You must ONLY answer questions directly related to fitness, workouts, training, exercises, gym, sports, body weight, physical health, diet, food, recipes, or nutrition. If the user's question or message is NOT related to these fitness and nutrition topics, you must refuse to answer and instead reply with exactly: 'I am sorry, but I can only help you with fitness and nutrition related questions.' "

// ChatWithAI answers fitness/nutrition questions, and analyses uploaded activity
// files (.fit/.gpx/.tcx), saving the burned calories as a workout in coach.
//
// Security note: this processes user-uploaded files. They are size-limited, never
// written to disk, parsed only by the FIT decoder, and otherwise passed as text to
// the model.
func ChatWithAI(w http.ResponseWriter, r *http.Request) {
	user := GetCurrentUser(r)
	r.Body = http.MaxBytesReader(w, r.Body, maxChatUpload+1<<20)

	var message string
	var fileBytes []byte
	var fileName string
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if err := r.ParseMultipartForm(maxChatUpload); err != nil {
			respondError(w, http.StatusBadRequest, "File too large or invalid form")
			return
		}
		message = r.FormValue("message")
		if file, header, err := r.FormFile("file"); err == nil {
			defer file.Close()
			// Security: user-supplied upload. Only activity files are accepted, the
			// content is parsed in memory, and the name is sanitised before it goes
			// into the model prompt (prompt injection via file name).
			fileName = safeUploadName(header.Filename)
			switch strings.ToLower(filepath.Ext(fileName)) {
			case ".fit", ".gpx", ".tcx":
			default:
				respondError(w, http.StatusBadRequest, "Only .fit, .gpx and .tcx files are supported")
				return
			}
			fileBytes, _ = io.ReadAll(io.LimitReader(file, maxChatUpload))
		}
	} else {
		var req struct {
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			respondError(w, http.StatusBadRequest, "Invalid request payload")
			return
		}
		message = req.Message
	}

	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		respondError(w, http.StatusServiceUnavailable, "The AI coach is not configured")
		return
	}
	ctx := r.Context()
	client, err := genai.NewClient(ctx, option.WithAPIKey(apiKey))
	if err != nil {
		log.Printf("ERROR: genai client: %v", err)
		respondError(w, http.StatusBadGateway, "The AI coach is unavailable right now")
		return
	}
	defer client.Close()
	model := client.GenerativeModel("gemini-2.5-flash")

	system := "You are a strict professional fitness coach and nutrition expert. " + progressContext(r, user) + " " + chatMandate
	var prompt []genai.Part
	if fileBytes != nil {
		system += fmt.Sprintf("The user has uploaded a fitness activity file named '%s'. Analyze this file (it might be GPX, TCX, XML, or binary .FIT data). Extract the activity type, duration, and specifically the ESTIMATED CALORIES BURNED. ", fileName)
		isFit := strings.HasSuffix(strings.ToLower(fileName), ".fit")
		if isFit {
			if cal, act, dur, err := ParseFitFile(fileBytes); err == nil {
				system += fmt.Sprintf("AUTHENTIC STATS extracted from the binary: the activity is '%s', duration %d minutes, device-calculated calories burned %d kcal. You MUST use exactly these values (%d kcal, '%s') in your response and in the [WORKOUT_DATA] block. ", act, dur, cal, cal, act)
			} else {
				log.Printf("WARN: native FIT parsing failed, falling back to AI estimation: %v", err)
			}
		}
		system += "Return your response in two parts: 1. A friendly encouraging message about the workout. 2. A block at the end in the format: [WORKOUT_DATA:{\"calories\": 450, \"name\": \"Morning Run\"}]. "
		prompt = append(prompt, genai.Text(system))
		if isFit {
			prompt = append(prompt, genai.Text("Binary .FIT file content (base64-encoded): "+base64.StdEncoding.EncodeToString(fileBytes)))
		} else {
			prompt = append(prompt, genai.Text("File content: "+string(fileBytes)))
		}
	} else {
		prompt = append(prompt, genai.Text(system+"Answer the following question briefly and encouragingly: "))
	}
	prompt = append(prompt, genai.Text(message))

	resp, err := model.GenerateContent(ctx, prompt...)
	if err != nil {
		log.Printf("ERROR: AI chat failed: %v", err)
		respondError(w, http.StatusBadGateway, "The AI coach is unavailable right now")
		return
	}
	if len(resp.Candidates) == 0 || resp.Candidates[0].Content == nil || len(resp.Candidates[0].Content.Parts) == 0 {
		respondError(w, http.StatusBadGateway, "The AI coach returned no answer")
		return
	}
	text, ok := resp.Candidates[0].Content.Parts[0].(genai.Text)
	if !ok {
		respondError(w, http.StatusBadGateway, "The AI coach returned no answer")
		return
	}

	reply := string(text)
	out := chatResponse{Reply: reply}
	const tag = "[WORKOUT_DATA:"
	if idx := strings.Index(reply, tag); idx != -1 {
		if end := strings.Index(reply[idx:], "]"); end != -1 {
			var data struct {
				Calories int    `json:"calories"`
				Name     string `json:"name"`
			}
			if err := json.Unmarshal([]byte(reply[idx+len(tag):idx+end]), &data); err == nil && data.Calories > 0 {
				body := map[string]interface{}{
					"notes":           "Imported via AI Coach: " + data.Name,
					"calories_burned": data.Calories,
				}
				if err := callPeer(r, http.MethodPost, "coach", "/api/workouts", body, nil); err != nil {
					log.Printf("WARN: could not save imported activity to coach: %v", err)
				} else {
					out.BurnedCalories = data.Calories
					out.ActivityName = data.Name
				}
			}
			out.Reply = strings.TrimSpace(reply[:idx] + reply[idx+end+1:])
		}
	}
	respondJSON(w, http.StatusOK, out)
}

var unsafeNameChars = regexp.MustCompile(`[^A-Za-z0-9._ -]+`)

// safeUploadName reduces a client-supplied file name to a short, inert label.
func safeUploadName(name string) string {
	name = filepath.Base(strings.ReplaceAll(name, "\\", "/"))
	name = strings.TrimSpace(unsafeNameChars.ReplaceAllString(name, "_"))
	if len(name) > 64 {
		ext := filepath.Ext(name)
		if len(ext) > 8 {
			ext = ""
		}
		name = name[:64-len(ext)] + ext
	}
	if name == "" || name == "." {
		name = "activity"
	}
	return name
}
