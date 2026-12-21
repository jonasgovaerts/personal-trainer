// Package auth holds the session shared by the three services.
//
// Only the core service is an OIDC relying party (see oidc.go). After login it
// writes an encrypted session cookie scoped to COOKIE_DOMAIN (e.g. ".jonasg.be"),
// so food and coach, which share SESSION_SECRET, can verify the same cookie
// without talking to Authentik or to core.
package auth

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gorilla/securecookie"
)

const sessionCookieName = "pt_session"
const sessionTTL = 7 * 24 * time.Hour

var (
	secureCookie *securecookie.SecureCookie
	cookieDomain string
	loginURL     string
	selfURL      string
)

// SessionData is the identity persisted in the signed+encrypted session cookie.
type SessionData struct {
	UserID   uint      `json:"uid"`
	Username string    `json:"username"`
	Name     string    `json:"name"`
	Email    string    `json:"email"`
	Expiry   time.Time `json:"expiry"`
}

type contextKey struct{}

var userContextKey = contextKey{}

func mustEnv(key string) string {
	v := os.Getenv(key)
	if strings.TrimSpace(v) == "" {
		log.Fatalf("FATAL: required environment variable %s is not set", key)
	}
	return v
}

// InitSession configures cookie handling. coreURL is where unauthenticated users
// are sent to log in; self is this service's public base URL (used for return_to).
func InitSession(coreURL, self string) {
	sessionSecret := mustEnv("SESSION_SECRET")
	if len(sessionSecret) < 32 {
		log.Println("WARN: SESSION_SECRET is shorter than 32 bytes; use a longer random value")
	}
	// securecookie needs a hash key (HMAC) and a 32-byte block key (AES-256); derive
	// independent keys from the one secret. Sessions from the monolith carry no user
	// ID and are rejected anyway, so changing the derivation logs everyone out once.
	hashKey := sha256.Sum256([]byte("pt-hash:" + sessionSecret))
	blockKey := sha256.Sum256([]byte("pt-block:" + sessionSecret))
	secureCookie = securecookie.New(hashKey[:], blockKey[:])
	secureCookie.MaxAge(int(sessionTTL.Seconds()))

	cookieDomain = os.Getenv("COOKIE_DOMAIN")
	loginURL = strings.TrimRight(coreURL, "/") + "/auth/login"
	selfURL = strings.TrimRight(self, "/")
}

func setSession(w http.ResponseWriter, data SessionData) error {
	encoded, err := secureCookie.Encode(sessionCookieName, data)
	if err != nil {
		return err
	}
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    encoded,
		Path:     "/",
		Domain:   cookieDomain,
		Expires:  data.Expiry,
		MaxAge:   int(sessionTTL.Seconds()),
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
	return nil
}

// readSession decodes and validates the session cookie. Several cookies with the
// same name can be present (an old host-only one next to the domain-wide one), so
// every candidate is tried.
func readSession(r *http.Request) (SessionData, bool) {
	for _, c := range r.Cookies() {
		if c.Name != sessionCookieName {
			continue
		}
		var data SessionData
		if err := secureCookie.Decode(sessionCookieName, c.Value, &data); err != nil {
			continue
		}
		if time.Now().After(data.Expiry) || data.UserID == 0 {
			continue
		}
		return data, true
	}
	return SessionData{}, false
}

// clearSession expires both the domain-wide and any legacy host-only cookie.
func clearSession(w http.ResponseWriter) {
	for _, domain := range []string{cookieDomain, ""} {
		http.SetCookie(w, &http.Cookie{
			Name:     sessionCookieName,
			Value:    "",
			Path:     "/",
			Domain:   domain,
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   true,
			SameSite: http.SameSiteLaxMode,
		})
		if cookieDomain == "" {
			break
		}
	}
}

// UserFromContext returns the authenticated user's session data, if present.
func UserFromContext(ctx context.Context) (SessionData, bool) {
	data, ok := ctx.Value(userContextKey).(SessionData)
	return data, ok
}

// UserID returns the authenticated user's ID (0 if absent, which RequireAuth prevents).
func UserID(r *http.Request) uint {
	data, _ := UserFromContext(r.Context())
	return data.UserID
}

// RequireAuth enforces a valid session on everything except the given public path
// prefixes. API calls get a 401 with the login URL; browser navigations are
// redirected to core's login with a return_to pointing back here.
func RequireAuth(publicPrefixes ...string) func(http.Handler) http.Handler {
	public := append([]string{"/auth/", "/api/meta", "/healthz"}, publicPrefixes...)
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			for _, p := range public {
				if strings.HasPrefix(r.URL.Path, p) {
					next.ServeHTTP(w, r)
					return
				}
			}

			if raw, isBearer := bearerToken(r); isBearer {
				// An app token never falls back to the cookie: a bad token is a 401.
				if bearer == nil {
					unauthorized(w, "bearer tokens are not enabled")
					return
				}
				data, ok := bearer.Authenticate(r.Context(), raw)
				if !ok {
					unauthorized(w, "invalid or expired token")
					return
				}
				next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userContextKey, data)))
				return
			}

			data, ok := readSession(r)
			if !ok {
				// Static assets (bundles, manifest, home-screen icons) need no login.
				// iOS and browsers fetch icons with GET or HEAD and often without cookies.
				if (r.Method == http.MethodGet || r.Method == http.MethodHead) && isPublicStatic(r.URL.Path) {
					next.ServeHTTP(w, r)
					return
				}
				if strings.HasPrefix(r.URL.Path, "/api/") || r.Method != http.MethodGet {
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusUnauthorized)
					json.NewEncoder(w).Encode(map[string]string{"error": "unauthenticated", "login_url": loginURL})
					return
				}
				http.Redirect(w, r, loginURL+"?return_to="+url.QueryEscape(selfURL+r.URL.RequestURI()), http.StatusFound)
				return
			}

			ctx := context.WithValue(r.Context(), userContextKey, data)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// isPublicStatic reports whether a path is a static file that needs no login:
// built assets, the web app manifest and icons (browsers and iOS fetch the
// manifest and home-screen icons without, or before, a session).
func isPublicStatic(p string) bool {
	if strings.HasPrefix(p, "/assets/") {
		return true
	}
	for _, ext := range []string{".webmanifest", ".svg", ".png", ".ico"} {
		if strings.HasSuffix(p, ext) {
			return true
		}
	}
	return false
}

// randomString returns a URL-safe random token of n bytes of entropy.
func randomString(n int) string {
	return base64.RawURLEncoding.EncodeToString(securecookie.GenerateRandomKey(n))
}
