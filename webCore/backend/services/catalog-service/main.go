package main

import (
	"localidad/backend/services/catalog-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/telemetry"
)

const service = "catalog-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	h := api.New(database, auth.TokensFromEnv())
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
