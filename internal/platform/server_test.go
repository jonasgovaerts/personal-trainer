package platform

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSPAHandler(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html>index</html>"), 0o644)
	os.WriteFile(filepath.Join(dir, "assets", "app-abc.js"), []byte("console.log(1)"), 0o644)
	os.WriteFile(filepath.Join(dir, "manifest.webmanifest"), []byte(`{"name":"x"}`), 0o644)
	h := spaHandler(dir)

	cases := []struct {
		path, wantBody, wantCache string
		wantCode                  int
	}{
		{"/assets/app-abc.js", "console.log", "immutable", http.StatusOK},
		{"/assets/app-old.js", "", "", http.StatusNotFound}, // stale chunk: 404, not index.html
		{"/month", "index", "no-cache", http.StatusOK},      // client route: SPA fallback
		{"/api/nope", "", "", http.StatusNotFound},
		{"/apple-touch-icon-precomposed.png", "", "", http.StatusNotFound}, // missing file: 404, not HTML
	}
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodGet, "/manifest.webmanifest", nil))
	if ct := rec.Header().Get("Content-Type"); ct != "application/manifest+json" {
		t.Errorf("manifest Content-Type %q", ct)
	}

	rec = httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodHead, "/manifest.webmanifest", nil))
	if rec.Code != http.StatusOK {
		t.Errorf("HEAD manifest: %d", rec.Code)
	}

	for _, c := range cases {
		rec := httptest.NewRecorder()
		h(rec, httptest.NewRequest(http.MethodGet, c.path, nil))
		if rec.Code != c.wantCode {
			t.Errorf("%s: code %d, want %d", c.path, rec.Code, c.wantCode)
		}
		if c.wantBody != "" && !strings.Contains(rec.Body.String(), c.wantBody) {
			t.Errorf("%s: body %q, want %q", c.path, rec.Body.String(), c.wantBody)
		}
		if strings.Contains(rec.Body.String(), "<html>") && c.wantCode == http.StatusNotFound {
			t.Errorf("%s: served index.html for a missing asset", c.path)
		}
		if c.wantCache != "" && !strings.Contains(rec.Header().Get("Cache-Control"), c.wantCache) {
			t.Errorf("%s: Cache-Control %q, want %q", c.path, rec.Header().Get("Cache-Control"), c.wantCache)
		}
	}
}
