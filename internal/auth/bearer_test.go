package auth

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/go-jose/go-jose/v4"
	"github.com/go-jose/go-jose/v4/jwt"
)

const testIssuer = "https://idp.example/application/o/jg-apps/"

func signer(t *testing.T) (jose.Signer, *rsa.PrivateKey) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	s, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: key},
		(&jose.SignerOptions{}).WithType("JWT").WithHeader("kid", "k1"))
	if err != nil {
		t.Fatal(err)
	}
	return s, key
}

func token(t *testing.T, s jose.Signer, claims map[string]any) string {
	t.Helper()
	raw, err := jwt.Signed(s).Claims(claims).Serialize()
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func claims(now time.Time, over map[string]any) map[string]any {
	c := map[string]any{"iss": testIssuer, "aud": "jg-ios", "sub": "abc", "preferred_username": "tester",
		"name": "Test User", "exp": now.Add(time.Hour).Unix(), "iat": now.Unix()}
	for k, v := range over {
		if v == nil {
			delete(c, k)
		} else {
			c[k] = v
		}
	}
	return c
}

func TestBearerMiddleware(t *testing.T) {
	s, key := signer(t)
	keys := &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}
	calls := 0
	bearer = NewBearer(testIssuer, "jg-ios", keys, func(_ context.Context, username, _ string) (uint, error) {
		calls++
		if username == "tester" {
			return 7, nil
		}
		return 0, errors.New("unknown user")
	})
	defer func() { bearer = nil }()
	other, _ := signer(t)
	now := time.Now()

	h := RequireAuth()(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u, _ := UserFromContext(r.Context())
		if u.UserID != 7 || u.Username != "tester" || u.Name != "Test User" {
			t.Errorf("user %+v", u)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	cases := map[string]struct {
		auth string
		code int
	}{
		"valid":          {"Bearer " + token(t, s, claims(now, nil)), 204},
		"lowercase":      {"bearer " + token(t, s, claims(now, nil)), 204},
		"email fallback": {"Bearer " + token(t, s, claims(now, map[string]any{"preferred_username": nil, "email": "tester"})), 204},
		"expired":        {"Bearer " + token(t, s, claims(now, map[string]any{"exp": now.Add(-time.Hour).Unix()})), 401},
		"wrong audience": {"Bearer " + token(t, s, claims(now, map[string]any{"aud": "other"})), 401},
		"wrong issuer":   {"Bearer " + token(t, s, claims(now, map[string]any{"iss": "https://evil.example/"})), 401},
		"wrong key":      {"Bearer " + token(t, other, claims(now, nil)), 401},
		"unknown user":   {"Bearer " + token(t, s, claims(now, map[string]any{"preferred_username": "nobody"})), 401},
		"no username":    {"Bearer " + token(t, s, claims(now, map[string]any{"preferred_username": nil})), 401},
		"garbage":        {"Bearer not-a-jwt", 401},
	}
	for name, c := range cases {
		t.Run(name, func(t *testing.T) {
			req := httptest.NewRequest("GET", "/api/profile", nil)
			req.Header.Set("Authorization", c.auth)
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != c.code {
				t.Fatalf("got %d want %d: %s", rec.Code, c.code, rec.Body.String())
			}
		})
	}
	// tester resolved once, then cached
	before := calls
	req := httptest.NewRequest("GET", "/api/profile", nil)
	req.Header.Set("Authorization", "Bearer "+token(t, s, claims(now, nil)))
	h.ServeHTTP(httptest.NewRecorder(), req)
	if calls != before {
		t.Fatal("user id not cached")
	}
}

func TestBearerDisabled(t *testing.T) {
	bearer = nil
	h := RequireAuth()(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(204) }))
	req := httptest.NewRequest("GET", "/api/profile", nil)
	req.Header.Set("Authorization", "Bearer x.y.z")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 401 {
		t.Fatalf("disabled bearer: %d", rec.Code)
	}
	// public paths keep their own auth (e.g. coach /mcp with its own token)
	req = httptest.NewRequest("GET", "/healthz", nil)
	req.Header.Set("Authorization", "Bearer x.y.z")
	rec = httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != 204 {
		t.Fatalf("public path with a bearer header: %d", rec.Code)
	}
}

func TestBearerUser(t *testing.T) {
	s, key := signer(t)
	keys := &oidc.StaticKeySet{PublicKeys: []crypto.PublicKey{&key.PublicKey}}
	req := func(h string) *http.Request {
		r := httptest.NewRequest("POST", "/api/health/ingest", nil)
		if h != "" {
			r.Header.Set("Authorization", h)
		}
		return r
	}
	good := "Bearer " + token(t, s, claims(time.Now(), nil))
	if _, ok := BearerUser(req(good)); ok {
		t.Fatal("bearer off must refuse")
	}
	bearer = NewBearer(testIssuer, "jg-ios", keys, func(_ context.Context, username, _ string) (uint, error) {
		if username == "tester" {
			return 7, nil
		}
		return 0, errors.New("unknown user")
	})
	defer func() { bearer = nil }()
	if u, ok := BearerUser(req(good)); !ok || u.UserID != 7 {
		t.Fatalf("valid token: %+v %v", u, ok)
	}
	if _, ok := BearerUser(req("")); ok {
		t.Fatal("no header")
	}
	if _, ok := BearerUser(req("Bearer not-a-jwt")); ok {
		t.Fatal("garbage token")
	}
}
