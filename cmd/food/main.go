// Command food serves the nutrition app: food log, meals, water, barcode/search
// and AI photo analysis. Login happens in core; food verifies the shared session.
//
// One-off NEVO import (instead of serving): food -import-nevo /path/to/NEVO.csv
package main

import (
	"context"
	"flag"
	"github.com/user/personal-trainer/internal/events"
	"log"
	"os"

	"github.com/user/personal-trainer/internal/auth"
	"github.com/user/personal-trainer/internal/food"
	"github.com/user/personal-trainer/internal/platform"
)

func main() {
	importNevo := flag.String("import-nevo", "", "import this NEVO CSV into the database and exit")
	flag.Parse()

	if *importNevo != "" {
		db := platform.ConnectDB(food.Models...)
		food.PrepareDB(db)
		n, err := food.ImportNevoFile(db, *importNevo, true)
		if err != nil {
			log.Printf("FATAL: NEVO import failed: %v", err)
			os.Exit(1)
		}
		log.Printf("INFO: imported %d NEVO foods (%s)", n, food.NevoAttribution)
		return
	}

	urls := platform.LoadURLs()
	db := platform.ConnectDB(food.Models...)
	food.PrepareDB(db)
	food.StartNevoImport(db, os.Getenv("NEVO_CSV"))
	auth.InitSession(urls.Core, urls.Food)
	auth.InitBearer(auth.LookupUserIn(db))
	events.Init("food", db)
	food.StartDaySummary(context.Background(), db)

	s := platform.NewServer("food", urls)
	food.Routes(s, db)
	s.Auth = auth.RequireAuth()
	s.Run()
}
