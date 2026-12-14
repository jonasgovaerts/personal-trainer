package auth

import (
	"context"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

const (
	stateCookieName  = "pt_oauth_state"
	nonceCookieName  = "pt_oauth_nonce"
	pkceCookieName   = "pt_oauth_pkce"
	returnCookieName = "pt_oauth_return"
)

// Provisioner maps an authenticated identity to a local user ID, creating the
// user on first login. Core supplies it; it owns the users table.
type Provisioner func(username, name string) (uint, error)

var (
	issuer       string
	baseURL      string
	verifier     *oidc.IDTokenVerifier
	oauth2Config oauth2.Config
	provision    Provisioner
	returnHosts  map[string]bool
)

// InitOIDC performs provider discovery for the core service. allowedHosts lists the
// hosts a post-login return_to may point at (the three apps); anything else falls
// back to "/" so the login endpoint can't be used as an open redirect.
func InitOIDC(p Provisioner, allowedHosts []string) {
	issuer = mustEnv("OIDC_ISSUER")
	clientID := mustEnv("OIDC_CLIENT_ID")
	baseURL = mustEnv("APP_BASE_URL")
	provision = p
	returnHosts = map[string]bool{}
	for _, h := range allowedHosts {
		returnHosts[h] = true
	}

	provider, err := oidc.NewProvider(context.Background(), issuer)
	if err != nil {
		log.Fatalf("FATAL: OIDC provider discovery failed for issuer %q: %v", issuer, err)
	}
	verifier = provider.Verifier(&oidc.Config{ClientID: clientID})
	oauth2Config = oauth2.Config{
		ClientID:     clientID,
		ClientSecret: mustEnv("OIDC_CLIENT_SECRET"),
		RedirectURL:  mustEnv("OIDC_REDIRECT_URL"),
		Endpoint:     provider.Endpoint(),
		Scopes:       []string{oidc.ScopeOpenID, "profile", "email"},
	}
	log.Printf("INFO: OIDC initialized (issuer=%s, client=%s)", issuer, clientID)
}

// tempCookie writes a short-lived, host-only cookie used during the OIDC handshake.
func tempCookie(w http.ResponseWriter, name, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name:     name,
		Value:    value,
		Path:     "/",
		MaxAge:   maxAge,
		HttpOnly: true,
		Secure:   true,
		SameSite: http.SameSiteLaxMode,
	})
}

// safeReturnTo accepts only absolute http(s) URLs on one of the three app hosts.
func safeReturnTo(raw string) string {
	if raw == "" {
		return ""
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || !returnHosts[u.Host] {
		return ""
	}
	if u.Scheme == "http" && !strings.HasPrefix(u.Hostname(), "localhost") && u.Hostname() != "127.0.0.1" {
		return ""
	}
	return u.String()
}

// HandleLogin starts the Authorization Code flow with PKCE, state and nonce.
func HandleLogin(w http.ResponseWriter, r *http.Request) {
	state := randomString(24)
	nonce := randomString(24)
	pkce := oauth2.GenerateVerifier()

	tempCookie(w, stateCookieName, state, 600)
	tempCookie(w, nonceCookieName, nonce, 600)
	tempCookie(w, pkceCookieName, pkce, 600)
	if rt := safeReturnTo(r.URL.Query().Get("return_to")); rt != "" {
		tempCookie(w, returnCookieName, rt, 600)
	} else {
		tempCookie(w, returnCookieName, "", -1)
	}

	http.Redirect(w, r, oauth2Config.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(pkce)), http.StatusFound)
}

// HandleCallback validates state, exchanges the code, verifies the ID token,
// provisions the local user and establishes the shared session.
func HandleCallback(w http.ResponseWriter, r *http.Request) {
	stateCookie, err := r.Cookie(stateCookieName)
	if err != nil || r.URL.Query().Get("state") != stateCookie.Value {
		http.Error(w, "Login failed, please try again.", http.StatusBadRequest)
		return
	}
	pkceCookie, err := r.Cookie(pkceCookieName)
	if err != nil {
		http.Error(w, "Login failed, please try again.", http.StatusBadRequest)
		return
	}

	ctx := r.Context()
	token, err := oauth2Config.Exchange(ctx, r.URL.Query().Get("code"), oauth2.VerifierOption(pkceCookie.Value))
	if err != nil {
		log.Printf("ERROR: token exchange failed: %v", err)
		http.Error(w, "Login failed, please try again.", http.StatusBadGateway)
		return
	}
	rawIDToken, ok := token.Extra("id_token").(string)
	if !ok {
		log.Println("ERROR: no id_token in token response")
		http.Error(w, "Login failed, please try again.", http.StatusBadGateway)
		return
	}
	idToken, err := verifier.Verify(ctx, rawIDToken)
	if err != nil {
		log.Printf("ERROR: id token verification failed: %v", err)
		http.Error(w, "Login failed, please try again.", http.StatusBadGateway)
		return
	}
	nonceCookie, err := r.Cookie(nonceCookieName)
	if err != nil || idToken.Nonce != nonceCookie.Value {
		http.Error(w, "Login failed, please try again.", http.StatusBadRequest)
		return
	}

	var claims struct {
		PreferredUsername string `json:"preferred_username"`
		Name              string `json:"name"`
		Email             string `json:"email"`
	}
	if err := idToken.Claims(&claims); err != nil {
		log.Printf("ERROR: parse claims: %v", err)
		http.Error(w, "Login failed, please try again.", http.StatusInternalServerError)
		return
	}
	username := claims.PreferredUsername
	if username == "" {
		username = claims.Email
	}
	if username == "" {
		log.Println("ERROR: no username claim in token")
		http.Error(w, "Login failed, please try again.", http.StatusBadGateway)
		return
	}
	name := claims.Name
	if name == "" {
		name = claims.Email
	}

	userID, err := provision(username, name)
	if err != nil {
		log.Printf("ERROR: provisioning user %q: %v", username, err)
		http.Error(w, "Login failed, please try again.", http.StatusInternalServerError)
		return
	}

	if err := setSession(w, SessionData{
		UserID:   userID,
		Username: username,
		Name:     name,
		Email:    claims.Email,
		Expiry:   time.Now().Add(sessionTTL),
	}); err != nil {
		log.Printf("ERROR: create session: %v", err)
		http.Error(w, "Login failed, please try again.", http.StatusInternalServerError)
		return
	}
	for _, n := range []string{stateCookieName, nonceCookieName, pkceCookieName} {
		tempCookie(w, n, "", -1)
	}

	dest := "/"
	if c, err := r.Cookie(returnCookieName); err == nil {
		if rt := safeReturnTo(c.Value); rt != "" {
			dest = rt
		}
		tempCookie(w, returnCookieName, "", -1)
	}
	log.Printf("INFO: user %q (id %d) authenticated via OIDC", username, userID)
	http.Redirect(w, r, dest, http.StatusFound)
}

// HandleLogout clears the session and performs RP-initiated logout at Authentik.
func HandleLogout(w http.ResponseWriter, r *http.Request) {
	clearSession(w)
	logoutURL := strings.TrimRight(issuer, "/") + "/end-session/?post_logout_redirect_uri=" + url.QueryEscape(baseURL)
	http.Redirect(w, r, logoutURL, http.StatusFound)
}
