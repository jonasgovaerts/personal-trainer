// Command core serves the account app: login (OIDC), profile and goals, body
// measurements, progress photos, Apple Health import and the AI coach chat.
package main

import (
	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/core"
	"github.com/user/personal-trainer/internal/platform"
	"github.com/user/personal-trainer/internal/storage"
)

func main() {
	urls := platform.LoadURLs()
	db := platform.ConnectDB(core.Models...)

	auth.InitSession(urls.Core, urls.Core)
	core.DB = db
	auth.InitOIDC(core.ProvisionUser, urls.Hosts())
	storage.Init()

	s := platform.NewServer("core", urls)
	core.Routes(s, db)
	// The Apple Health webhook authenticates with its own API key.
	s.Auth = auth.RequireAuth("/api/health/ingest")
	s.Run()
}
