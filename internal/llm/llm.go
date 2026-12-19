// Package llm is a minimal client for an OpenAI-compatible chat completions API
// (for example a LiteLLM gateway in front of local Ollama models).
//
// Configuration (environment):
//
//	LLM_BASE_URL  base URL including the API prefix, e.g. http://litellm:4000/v1 (required)
//	LLM_API_KEY   bearer token for the gateway (optional for unauthenticated gateways)
//	LLM_MODEL     model name as the gateway knows it (default "qwen4"); must support images for photo analysis
//	LLM_TIMEOUT   request timeout as a Go duration (default "180s"; local models can be slow)
package llm

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"
)

// ErrNotConfigured is returned when LLM_BASE_URL is not set.
var ErrNotConfigured = errors.New("llm: LLM_BASE_URL is not set")

// Part is one piece of a user message: text or an image.
type Part struct {
	Text      string
	ImageData []byte
	ImageMIME string // e.g. "image/jpeg"
}

// Text returns a text part.
func Text(s string) Part { return Part{Text: s} }

// Image returns an image part.
func Image(mime string, data []byte) Part { return Part{ImageData: data, ImageMIME: mime} }

// Request is one chat completion call.
type Request struct {
	System string
	Parts  []Part
	JSON   bool // ask for a JSON object response
	// ReasoningEffort is passed to the gateway as reasoning_effort when set
	// (LiteLLM maps it onto the model, e.g. "none" turns Qwen's thinking off).
	ReasoningEffort string
	// Timeout overrides LLM_TIMEOUT for this call (long generations).
	Timeout time.Duration
}

// Configured reports whether a gateway URL is set.
func Configured() bool { return strings.TrimSpace(os.Getenv("LLM_BASE_URL")) != "" }

type contentPart struct {
	Type     string    `json:"type"`
	Text     string    `json:"text,omitempty"`
	ImageURL *imageURL `json:"image_url,omitempty"`
}

type imageURL struct {
	URL string `json:"url"`
}

type message struct {
	Role    string      `json:"role"`
	Content interface{} `json:"content"`
}

type chatRequest struct {
	Model           string            `json:"model"`
	Messages        []message         `json:"messages"`
	ResponseFormat  map[string]string `json:"response_format,omitempty"`
	ReasoningEffort string            `json:"reasoning_effort,omitempty"`
}

type chatResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
}

var thinkRe = regexp.MustCompile(`(?s)<think>.*?</think>`)

// Complete sends the request and returns the assistant's text.
// Reasoning blocks (<think>...</think>) are stripped.
func Complete(ctx context.Context, req Request) (string, error) {
	base := strings.TrimRight(strings.TrimSpace(os.Getenv("LLM_BASE_URL")), "/")
	if base == "" {
		return "", ErrNotConfigured
	}
	model := strings.TrimSpace(os.Getenv("LLM_MODEL"))
	if model == "" {
		model = "qwen4"
	}
	timeout := 180 * time.Second
	if d, err := time.ParseDuration(os.Getenv("LLM_TIMEOUT")); err == nil && d > 0 {
		timeout = d
	}
	if req.Timeout > 0 {
		timeout = req.Timeout
	}

	var msgs []message
	if req.System != "" {
		msgs = append(msgs, message{Role: "system", Content: req.System})
	}
	parts := make([]contentPart, 0, len(req.Parts))
	for _, p := range req.Parts {
		if p.ImageData != nil {
			mime := p.ImageMIME
			if mime == "" {
				mime = "image/jpeg"
			}
			parts = append(parts, contentPart{Type: "image_url", ImageURL: &imageURL{
				URL: "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(p.ImageData),
			}})
			continue
		}
		parts = append(parts, contentPart{Type: "text", Text: p.Text})
	}
	msgs = append(msgs, message{Role: "user", Content: parts})

	body := chatRequest{Model: model, Messages: msgs, ReasoningEffort: req.ReasoningEffort}
	if req.JSON {
		body.ResponseFormat = map[string]string{"type": "json_object"}
	}
	buf, err := json.Marshal(body)
	if err != nil {
		return "", err
	}

	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/chat/completions", bytes.NewReader(buf))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	if key := strings.TrimSpace(os.Getenv("LLM_API_KEY")); key != "" {
		httpReq.Header.Set("Authorization", "Bearer "+key)
	}

	resp, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("llm: request failed: %w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return "", fmt.Errorf("llm: read response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		snippet := string(raw)
		if len(snippet) > 300 {
			snippet = snippet[:300]
		}
		return "", fmt.Errorf("llm: status %d: %s", resp.StatusCode, snippet)
	}
	var out chatResponse
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", fmt.Errorf("llm: decode response: %w", err)
	}
	if len(out.Choices) == 0 {
		return "", errors.New("llm: empty response")
	}
	text := strings.TrimSpace(thinkRe.ReplaceAllString(out.Choices[0].Message.Content, ""))
	if text == "" {
		return "", errors.New("llm: empty response")
	}
	return text, nil
}

// StripCodeFence removes a surrounding ```json ... ``` fence if present.
func StripCodeFence(s string) string {
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "```json")
	s = strings.TrimPrefix(s, "```")
	s = strings.TrimSuffix(s, "```")
	return strings.TrimSpace(s)
}
