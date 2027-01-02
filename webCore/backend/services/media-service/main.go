package main

import (
	"localidad/backend/services/media-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/telemetry"
)

const service = "media-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	h := api.New(database, auth.TokensFromEnv(), config.String("MEDIA_DIR", "/data"), int64(config.Int("MEDIA_QUOTA_MB", 500))<<20)
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
