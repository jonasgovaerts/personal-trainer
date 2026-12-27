// Command coach serves the training app: equipment, exercise library, routines,
// workout sessions and history. Login happens in core; coach verifies the shared session.
package main

import (
	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/coach"
	"github.com/user/personal-trainer/internal/events"
	"github.com/user/personal-trainer/internal/platform"
)

func main() {
	urls := platform.LoadURLs()
	db := platform.ConnectDB(coach.Models...)
	coach.Seed(db)
	auth.InitSession(urls.Core, urls.Coach)
	auth.InitBearer(auth.LookupUserIn(db))
	events.Init("coach", db)
	coach.StartGarmin(db)

	s := platform.NewServer("coach", urls)
	coach.Routes(s, db)
	coach.RegisterMCPRoutes(s)
	s.Auth = auth.RequireAuth("/mcp")
	s.Run()
}
