package main

import (
	_ "time/tzdata" // la imagen Alpine no trae zonas horarias

	"localidad/backend/services/reservations-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/notify"
	"localidad/backend/shared/sse"
	"localidad/backend/shared/telemetry"
)

const service = "reservations-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	hub := sse.NewHub(ctx)
	go notify.Listen(ctx, database, "reservations_changed", func(c notify.Change) {
		hub.Publish(c.TenantID, sse.Message{Event: "changed", Data: map[string]bool{"changed": true}})
	})
	h := api.New(database, auth.TokensFromEnv(), hub)
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
