package main

import (
	"localidad/backend/services/observability-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/sse"
)

const service = "observability-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	h := api.New(database, auth.TokensFromEnv(), sse.NewHub(ctx), api.Config{
		Threshold:  config.Float("ALERT_ERROR_RATE_THRESHOLD", 0.05),
		Window:     config.Int("ALERT_WINDOW_SECONDS", 300),
		WebhookURL: config.String("ALERT_WEBHOOK_URL", ""),
		LokiURL:    config.String("LOKI_URL", ""),
	})
	h.Start(ctx)
	// No reporta sus propias peticiones: cada evento generaría otro.
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, nil, h.Routes))
}
