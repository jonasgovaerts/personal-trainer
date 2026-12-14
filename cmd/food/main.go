// Command food serves the nutrition app: food log, meals, water, barcode/search
// and AI photo analysis. Login happens in core; food verifies the shared session.
package main

import (
	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/food"
	"github.com/user/personal-trainer/internal/platform"
)

func main() {
	urls := platform.LoadURLs()
	db := platform.ConnectDB(food.Models...)
	auth.InitSession(urls.Core, urls.Food)

	s := platform.NewServer("food", urls)
	food.Routes(s, db)
	s.Auth = auth.RequireAuth()
	s.Run()
}
