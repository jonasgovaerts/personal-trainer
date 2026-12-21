package auth

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"

	"github.com/coreos/go-oidc/v3/oidc"
	"gorm.io/gorm"
)

// UserResolver maps a token's username to the local user ID. Core provisions the user (as at web login);
// food and coach only look it up in the shared users table.
type UserResolver func(ctx context.Context, username, name string) (uint, error)

// Bearer verifies access tokens of the JG apps (Authentik application jg-apps, client jg-ios) so the iPhone apps
// can call the API with "Authorization: Bearer <JWT>". The cookie flow is unchanged.
type Bearer struct {
	verifier *oidc.IDTokenVerifier
	resolve  UserResolver

	mu    sync.Mutex
	users map[string]uint
}

var bearer *Bearer

// Default token settings (docs/ARCHITECTURE.md of JG Hub).
const (
	defaultBearerIssuer   = "https://authentik.jonasg.be/application/o/jg-apps/"
	defaultBearerAudience = "jg-ios"
)

// InitBearer enables bearer tokens. BEARER_ISSUER (default jg-apps; "off" disables), BEARER_AUDIENCE (default
// jg-ios) and BEARER_JWKS_URL (default <issuer>jwks/) configure it. Keys are fetched on first use, so a start
// without Authentik works.
func InitBearer(resolve UserResolver) {
	issuer := envOr("BEARER_ISSUER", defaultBearerIssuer)
	if issuer == "off" {
		bearer = nil
		log.Println("INFO: bearer tokens disabled")
		return
	}
	jwks := envOr("BEARER_JWKS_URL", strings.TrimRight(issuer, "/")+"/jwks/")
	bearer = NewBearer(issuer, envOr("BEARER_AUDIENCE", defaultBearerAudience), oidc.NewRemoteKeySet(context.Background(), jwks), resolve)
	log.Printf("INFO: bearer tokens accepted (issuer=%s)", issuer)
}

// NewBearer builds a verifier; tests pass a static key set.
func NewBearer(issuer, audience string, keys oidc.KeySet, resolve UserResolver) *Bearer {
	return &Bearer{
		verifier: oidc.NewVerifier(issuer, keys, &oidc.Config{ClientID: audience, SupportedSigningAlgs: []string{oidc.RS256}}),
		resolve:  resolve,
		users:    map[string]uint{},
	}
}

func envOr(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

// Authenticate verifies the token and returns the session it stands for.
func (b *Bearer) Authenticate(ctx context.Context, raw string) (SessionData, bool) {
	tok, err := b.verifier.Verify(ctx, raw)
	if err != nil {
		return SessionData{}, false
	}
	var c struct {
		PreferredUsername string `json:"preferred_username"`
		Email             string `json:"email"`
		Name              string `json:"name"`
	}
	if err := tok.Claims(&c); err != nil {
		return SessionData{}, false
	}
	username := c.PreferredUsername
	if username == "" {
		username = c.Email
	}
	if username == "" {
		return SessionData{}, false
	}
	b.mu.Lock()
	id, ok := b.users[username]
	b.mu.Unlock()
	if !ok {
		if id, err = b.resolve(ctx, username, c.Name); err != nil || id == 0 {
			return SessionData{}, false
		}
		b.mu.Lock()
		b.users[username] = id
		b.mu.Unlock()
	}
	return SessionData{UserID: id, Username: username, Name: c.Name, Email: c.Email, Expiry: tok.Expiry}, true
}

// BearerUser authenticates an "Authorization: Bearer" app token on a route that RequireAuth leaves public (the
// Health ingest, which also takes a Health Auto Export key). ok is false without a header, with bearer tokens off,
// or for a bad token.
func BearerUser(r *http.Request) (SessionData, bool) {
	raw, ok := bearerToken(r)
	if !ok || bearer == nil {
		return SessionData{}, false
	}
	return bearer.Authenticate(r.Context(), raw)
}

// bearerToken returns the token of an "Authorization: Bearer" header.
func bearerToken(r *http.Request) (string, bool) {
	h := r.Header.Get("Authorization")
	if len(h) < 8 || !strings.EqualFold(h[:7], "Bearer ") {
		return "", false
	}
	return strings.TrimSpace(h[7:]), true
}

func unauthorized(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("WWW-Authenticate", `Bearer error="invalid_token"`)
	w.WriteHeader(http.StatusUnauthorized)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg, "login_url": loginURL})
}

// LookupUserIn resolves a username in the shared users table (owned by core) without creating users. Food and
// coach use it: a new account is made by core on the first web login or the first app call to core.
func LookupUserIn(db *gorm.DB) UserResolver {
	return func(ctx context.Context, username, _ string) (uint, error) {
		var id uint
		err := db.WithContext(ctx).Raw(`SELECT id FROM users WHERE username = ?`, username).Scan(&id).Error
		return id, err
	}
}
