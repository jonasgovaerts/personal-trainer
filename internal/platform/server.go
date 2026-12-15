package platform

import (
	"log"
	"mime"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"
	"time"
)

// URLs holds the public base URLs of the three apps. They are used for the app
// switcher, cross-service API calls from the browser, the CORS allowlist and the
// login return_to allowlist.
type URLs struct {
	Core  string `json:"core"`
	Food  string `json:"food"`
	Coach string `json:"coach"`
}

// LoadURLs reads CORE_URL, FOOD_URL and COACH_URL (defaults suit local development).
func LoadURLs() URLs {
	return URLs{
		Core:  strings.TrimRight(Env("CORE_URL", "http://localhost:8081"), "/"),
		Food:  strings.TrimRight(Env("FOOD_URL", "http://localhost:8082"), "/"),
		Coach: strings.TrimRight(Env("COACH_URL", "http://localhost:8083"), "/"),
	}
}

// Origins returns the scheme://host origins of all three apps.
func (u URLs) Origins() []string {
	var out []string
	for _, raw := range []string{u.Core, u.Food, u.Coach} {
		if p, err := url.Parse(raw); err == nil && p.Host != "" {
			out = append(out, p.Scheme+"://"+p.Host)
		}
	}
	return out
}

// Hosts returns the host[:port] of all three apps.
func (u URLs) Hosts() []string {
	var out []string
	for _, raw := range []string{u.Core, u.Food, u.Coach} {
		if p, err := url.Parse(raw); err == nil && p.Host != "" {
			out = append(out, p.Host)
		}
	}
	return out
}

// Self returns the base URL of the named service.
func (u URLs) Self(service string) string {
	switch service {
	case "food":
		return u.Food
	case "coach":
		return u.Coach
	default:
		return u.Core
	}
}

// Server bundles the router and the shared middleware for one service.
type Server struct {
	Name string
	URLs URLs
	Mux  *http.ServeMux
	// Auth wraps the mux; it receives the request after CORS handling.
	Auth func(http.Handler) http.Handler
}

// NewServer creates a server with the public /api/meta and /healthz routes registered.
func NewServer(name string, urls URLs) *Server {
	s := &Server{Name: name, URLs: urls, Mux: http.NewServeMux()}
	s.Mux.HandleFunc("GET /api/meta", func(w http.ResponseWriter, r *http.Request) {
		JSON(w, http.StatusOK, map[string]interface{}{
			"service":   name,
			"urls":      urls,
			"login_url": urls.Core + "/auth/login",
		})
	})
	s.Mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("ok"))
	})
	return s
}

// Run serves the SPA from ./static (with index.html fallback) and starts listening.
func (s *Server) Run() {
	log.Printf("INFO: starting %s service (commit: %s)", s.Name, commitMessage())

	staticDir := Env("STATIC_DIR", "./static")
	s.Mux.HandleFunc("/", spaHandler(staticDir))

	var h http.Handler = s.Mux
	if s.Auth != nil {
		h = s.Auth(h)
	}
	h = logging(cors(s.URLs.Origins(), h))

	port := Env("PORT", "8080")
	srv := &http.Server{
		Addr:              ":" + port,
		Handler:           h,
		ReadHeaderTimeout: 10 * time.Second,
	}
	log.Printf("INFO: %s listening on :%s", s.Name, port)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("FATAL: server stopped: %v", err)
	}
}

func init() {
	// Go does not know .webmanifest; browsers expect this type for the web app manifest.
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
}

func spaHandler(staticDir string) http.HandlerFunc {
	fs := http.FileServer(http.Dir(staticDir))
	index := filepath.Join(staticDir, "index.html")
	return func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			Error(w, http.StatusNotFound, "not found")
			return
		}
		p := filepath.Join(staticDir, filepath.Clean("/"+r.URL.Path))
		if fi, err := os.Stat(p); err != nil || fi.IsDir() {
			// A missing hashed asset (an old chunk after a redeploy) must 404, not get
			// index.html: the client then reloads once to pick up the new build.
			// The same goes for any other missing file (e.g. iOS probing
			// /apple-touch-icon-precomposed.png): HTML under an image URL breaks icons.
			if strings.HasPrefix(r.URL.Path, "/assets/") || path.Ext(r.URL.Path) != "" {
				http.NotFound(w, r)
				return
			}
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, index)
			return
		}
		if strings.HasPrefix(r.URL.Path, "/assets/") {
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		fs.ServeHTTP(w, r)
	}
}

// cors allows credentialed requests from the three app origins only, so the food
// app can read goals from core, and so on. Same-site cookies make this work across
// subdomains of one registrable domain.
func cors(origins []string, next http.Handler) http.Handler {
	allowed := map[string]bool{}
	for _, o := range origins {
		allowed[o] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if origin := r.Header.Get("Origin"); origin != "" && allowed[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
			w.Header().Add("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func logging(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		sw := &statusWriter{ResponseWriter: w, status: http.StatusOK}
		next.ServeHTTP(sw, r)
		if r.URL.Path == "/healthz" {
			return
		}
		log.Printf("[%s] %s %s %d %s", r.RemoteAddr, r.Method, r.URL.Path, sw.status, time.Since(start))
	})
}

func commitMessage() string {
	if b, err := os.ReadFile("commit.txt"); err == nil {
		return strings.TrimSpace(string(b))
	}
	if out, err := exec.Command("git", "log", "-1", "--pretty=%s").Output(); err == nil {
		return strings.TrimSpace(string(out))
	}
	return "unknown"
}
