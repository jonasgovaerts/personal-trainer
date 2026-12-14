package platform

import (
	"encoding/json"
	"log"
	"net/http"
)

// JSON writes payload as a JSON response with the given status.
func JSON(w http.ResponseWriter, status int, payload interface{}) {
	body, err := json.Marshal(payload)
	if err != nil {
		log.Printf("ERROR: marshal response: %v", err)
		http.Error(w, `{"error":"internal error"}`, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	w.Write(body)
}

// Error writes a JSON error. The message is shown to users, so it must stay generic:
// put details in the server log via Log, never in the message.
func Error(w http.ResponseWriter, status int, message string) {
	log.Printf("ERROR: %d - %s", status, message)
	JSON(w, status, map[string]string{"error": message})
}
