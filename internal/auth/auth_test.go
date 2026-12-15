package auth

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func setup(t *testing.T) {
	t.Helper()
	t.Setenv("SESSION_SECRET", strings.Repeat("s", 48))
	t.Setenv("COOKIE_DOMAIN", ".example.test")
	InitSession("https://core.example.test", "https://food.example.test")
	returnHosts = map[string]bool{
		"core.example.test": true,
		"food.example.test": true,
		"localhost:5174":    true,
	}
}

func TestSafeReturnTo(t *testing.T) {
	setup(t)
	cases := map[string]string{
		"":                                     "",
		"https://food.example.test/month?x=1":  "https://food.example.test/month?x=1",
		"https://core.example.test/":           "https://core.example.test/",
		"http://localhost:5174/":               "http://localhost:5174/",
		"http://food.example.test/":            "", // plain http only for localhost
		"https://evil.test/":                   "",
		"https://food.example.test.evil.test/": "",
		"//evil.test/":                         "",
		"/relative":                            "",
		"javascript:alert(1)":                  "",
		"https://user@evil.test/":              "",
	}
	for in, want := range cases {
		if got := safeReturnTo(in); got != want {
			t.Errorf("safeReturnTo(%q) = %q, want %q", in, got, want)
		}
	}
}

func sessionCookie(t *testing.T, data SessionData) *http.Cookie {
	t.Helper()
	rec := httptest.NewRecorder()
	if err := setSession(rec, data); err != nil {
		t.Fatal(err)
	}
	c := rec.Result().Cookies()[0]
	if c.Domain != "example.test" || !c.HttpOnly || !c.Secure {
		t.Fatalf("cookie attributes wrong: domain=%q httponly=%v secure=%v", c.Domain, c.HttpOnly, c.Secure)
	}
	return c
}

func TestSessionRoundTrip(t *testing.T) {
	setup(t)
	c := sessionCookie(t, SessionData{UserID: 7, Username: "u", Expiry: time.Now().Add(time.Hour)})

	req := httptest.NewRequest(http.MethodGet, "/api/x", nil)
	req.AddCookie(c)
	got, ok := readSession(req)
	if !ok || got.UserID != 7 {
		t.Fatalf("readSession = %+v, %v", got, ok)
	}

	// A different secret (another deployment) must not accept the cookie.
	t.Setenv("SESSION_SECRET", strings.Repeat("x", 48))
	InitSession("https://core.example.test", "https://food.example.test")
	if _, ok := readSession(req); ok {
		t.Fatal("cookie accepted under a different SESSION_SECRET")
	}
}

func TestSessionRejectsExpiredAndAnonymous(t *testing.T) {
	setup(t)
	for name, data := range map[string]SessionData{
		"expired": {UserID: 1, Expiry: time.Now().Add(-time.Minute)},
		"no user": {UserID: 0, Expiry: time.Now().Add(time.Hour)},
	} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.AddCookie(sessionCookie(t, data))
		if _, ok := readSession(req); ok {
			t.Errorf("%s session accepted", name)
		}
	}
}

func TestRequireAuth(t *testing.T) {
	setup(t)
	h := RequireAuth()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte{byte('0' + UserID(r))})
	}))
	serve := func(method, path string, c *http.Cookie) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, nil)
		if c != nil {
			req.AddCookie(c)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec
	}

	if rec := serve(http.MethodGet, "/api/summary/today", nil); rec.Code != http.StatusUnauthorized ||
		!strings.Contains(rec.Body.String(), "https://core.example.test/auth/login") {
		t.Errorf("api without session: %d %s", rec.Code, rec.Body)
	}
	if rec := serve(http.MethodPost, "/meals", nil); rec.Code != http.StatusUnauthorized {
		t.Errorf("non-GET without session: %d", rec.Code)
	}
	rec := serve(http.MethodGet, "/month?d=1", nil)
	want := "https://core.example.test/auth/login?return_to=https%3A%2F%2Ffood.example.test%2Fmonth%3Fd%3D1"
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != want {
		t.Errorf("page without session: %d %q", rec.Code, rec.Header().Get("Location"))
	}
	for _, m := range []string{http.MethodGet, http.MethodHead} {
		if rec := serve(m, "/apple-touch-icon.png", nil); rec.Code != http.StatusOK {
			t.Errorf("%s icon without session: %d", m, rec.Code)
		}
	}
	if rec := serve(http.MethodPost, "/icon.png", nil); rec.Code != http.StatusUnauthorized {
		t.Errorf("POST to a static path without session: %d", rec.Code)
	}
	for _, p := range []string{"/api/meta", "/healthz", "/auth/login"} {
		if rec := serve(http.MethodGet, p, nil); rec.Code != http.StatusOK {
			t.Errorf("public %s: %d", p, rec.Code)
		}
	}

	c := sessionCookie(t, SessionData{UserID: 3, Expiry: time.Now().Add(time.Hour)})
	if rec := serve(http.MethodGet, "/api/summary/today", c); rec.Code != http.StatusOK || rec.Body.String() != "3" {
		t.Errorf("with session: %d %q", rec.Code, rec.Body)
	}
}

func TestIsPublicStatic(t *testing.T) {
	for p, want := range map[string]bool{
		"/assets/index-abc.js":  true,
		"/manifest.webmanifest": true,
		"/apple-touch-icon.png": true,
		"/icon-512.png":         true,
		"/favicon.svg":          true,
		"/":                     false,
		"/month":                false,
		"/api/nutrition":        false,
	} {
		if got := isPublicStatic(p); got != want {
			t.Errorf("isPublicStatic(%q) = %v, want %v", p, got, want)
		}
	}
}
