package coach

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestEstimateKcal(t *testing.T) {
	tests := []struct {
		sport     string
		intensity string
		min       int
		weight    float64
		want      int
	}{
		{"running", "moderate", 60, 75, int(9.8 * 75)},
		{"running", "easy", 30, 75, 263},
		{"cycling", "hard", 60, 80, 800},
		{"strength", "", 45, 90, 338},
		{"rest", "moderate", 10, 75, 0},
		{"running", "", 60, 0, int(9.8 * 75)}, // weight fallback
	}
	for _, tc := range tests {
		if got := estimateKcal(tc.sport, tc.intensity, tc.min, tc.weight); got != tc.want {
			t.Errorf("estimateKcal(%q,%q,%d,%v) = %d, want %d", tc.sport, tc.intensity, tc.min, tc.weight, got, tc.want)
		}
	}
}

// mcpRPCResult decodes a JSON-RPC response envelope.
type mcpRPCResult struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
	} `json:"error"`
}

func mcpRPC(t *testing.T, body string) mcpRPCResult {
	t.Helper()
	resp, status := mcpDispatch([]byte(body))
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200", status)
	}
	b, _ := json.Marshal(resp)
	var out mcpRPCResult
	if err := json.Unmarshal(b, &out); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	return out
}

func TestMCPInitialize(t *testing.T) {
	out := mcpRPC(t, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}`)
	if out.Error != nil {
		t.Fatalf("unexpected error: %+v", out.Error)
	}
	var res struct {
		ProtocolVersion string `json:"protocolVersion"`
		ServerInfo      struct {
			Name    string `json:"name"`
			Version string `json:"version"`
		} `json:"serverInfo"`
		Capabilities struct {
			Tools json.RawMessage `json:"tools"`
		} `json:"capabilities"`
		Instructions string `json:"instructions"`
	}
	if err := json.Unmarshal(out.Result, &res); err != nil {
		t.Fatalf("unmarshal result: %v", err)
	}
	if res.ProtocolVersion != "2025-06-18" {
		t.Errorf("protocolVersion = %q", res.ProtocolVersion)
	}
	if res.ServerInfo.Name != "personal-coach" {
		t.Errorf("serverInfo.name = %q", res.ServerInfo.Name)
	}
	if res.Instructions == "" {
		t.Errorf("instructions empty")
	}
}

func TestMCPInitializeOldVersion(t *testing.T) {
	out := mcpRPC(t, `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26"}}`)
	var res struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	json.Unmarshal(out.Result, &res)
	if res.ProtocolVersion != "2025-03-26" {
		t.Errorf("protocolVersion = %q, want 2025-03-26", res.ProtocolVersion)
	}
}

func TestMCPUnknownMethod(t *testing.T) {
	out := mcpRPC(t, `{"jsonrpc":"2.0","id":1,"method":"nope"}`)
	if out.Error == nil || out.Error.Code != -32601 {
		t.Errorf("want error code -32601, got %+v", out.Error)
	}
}

func TestMCPRawBadJSON(t *testing.T) {
	out := mcpRPC(t, `{not json`)
	if out.Error == nil || out.Error.Code != -32700 {
		t.Errorf("want error code -32700, got %+v", out.Error)
	}
}

func TestMCPNotification(t *testing.T) {
	resp, status := mcpDispatch([]byte(`{"jsonrpc":"2.0","method":"notifications/initialized"}`))
	if status != http.StatusAccepted {
		t.Fatalf("status = %d, want 202", status)
	}
	if resp != nil {
		t.Fatalf("response should be nil for notification, got %v", resp)
	}
}

func TestMCPToolsList(t *testing.T) {
	out := mcpRPC(t, `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`)
	if out.Error != nil {
		t.Fatalf("unexpected error: %+v", out.Error)
	}
	var res struct {
		Tools []struct {
			Name        string `json:"name"`
			InputSchema struct {
				Type string `json:"type"`
			} `json:"inputSchema"`
		} `json:"tools"`
	}
	if err := json.Unmarshal(out.Result, &res); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if len(res.Tools) != 5 {
		t.Fatalf("want 5 tools, got %d", len(res.Tools))
	}
	for _, tool := range res.Tools {
		if tool.InputSchema.Type != "object" {
			t.Errorf("tool %q inputSchema.type = %q, want object", tool.Name, tool.InputSchema.Type)
		}
	}
}

func TestMCPToolsCallUnknown(t *testing.T) {
	out := mcpRPC(t, `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"nope","arguments":{}}}`)
	if out.Error != nil {
		t.Fatalf("unexpected JSON-RPC error: %+v", out.Error)
	}
	var res struct {
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
		IsError bool `json:"isError"`
	}
	if err := json.Unmarshal(out.Result, &res); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if !res.IsError {
		t.Errorf("want isError true for unknown tool")
	}
	if len(res.Content) == 0 || res.Content[0].Type != "text" {
		t.Errorf("want text content, got %v", res.Content)
	}
}

func mcpPost(t *testing.T, token, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(body))
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	mcpHandler(w, req)
	return w
}

func TestMCPBearerMissing(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	w := mcpPost(t, "", `{"jsonrpc":"2.0","id":1,"method":"ping"}`)
	if w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", w.Code)
	}
}

func TestMCPBearerWrong(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	w := mcpPost(t, "wrong", `{"jsonrpc":"2.0","id":1,"method":"ping"}`)
	if w.Code != http.StatusUnauthorized {
		t.Errorf("status = %d, want 401", w.Code)
	}
}

func TestMCPBearerUnset(t *testing.T) {
	os.Unsetenv("MCP_TOKEN")
	w := mcpPost(t, "", `{"jsonrpc":"2.0","id":1,"method":"ping"}`)
	if w.Code != http.StatusNotFound {
		t.Errorf("status = %d, want 404", w.Code)
	}
}

func TestMCPBearerOK(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	w := mcpPost(t, "secret", `{"jsonrpc":"2.0","id":1,"method":"ping"}`)
	if w.Code != http.StatusOK {
		t.Errorf("status = %d, want 200", w.Code)
	}
}

func TestMCPNotification202(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	w := mcpPost(t, "secret", `{"jsonrpc":"2.0","method":"notifications/initialized"}`)
	if w.Code != http.StatusAccepted {
		t.Errorf("status = %d, want 202", w.Code)
	}
	if w.Body.Len() != 0 {
		t.Errorf("expected empty body, got %q", w.Body.String())
	}
}

func TestMCPGET405(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	req := httptest.NewRequest(http.MethodGet, "/mcp", nil)
	w := httptest.NewRecorder()
	mcpHandler(w, req)
	if w.Code != http.StatusMethodNotAllowed {
		t.Errorf("status = %d, want 405", w.Code)
	}
}

func TestMCPDELETE405(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	req := httptest.NewRequest(http.MethodDelete, "/mcp", nil)
	w := httptest.NewRecorder()
	mcpHandler(w, req)
	if w.Code != http.StatusMethodNotAllowed {
		t.Errorf("status = %d, want 405", w.Code)
	}
}

func TestMCPHandlerIDEcho(t *testing.T) {
	os.Setenv("MCP_TOKEN", "secret")
	defer os.Unsetenv("MCP_TOKEN")
	for _, tc := range []struct {
		reqID  string
		wantID string
	}{
		{reqID: "42", wantID: "42"},
		{reqID: `"abc"`, wantID: `"abc"`},
	} {
		w := mcpPost(t, "secret", `{"jsonrpc":"2.0","id":`+tc.reqID+`,"method":"ping"}`)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200", w.Code)
		}
		var res struct {
			ID json.RawMessage `json:"id"`
		}
		if err := json.NewDecoder(w.Body).Decode(&res); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if string(res.ID) != tc.wantID {
			t.Errorf("response id = %s, want %s", res.ID, tc.wantID)
		}
	}
}
