package main

import (
	"localidad/backend/services/orders-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/notify"
	"localidad/backend/shared/sse"
	"localidad/backend/shared/telemetry"
)

const service = "orders-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	hub := sse.NewHub(ctx)
	go notify.Listen(ctx, database, "orders_changed", func(c notify.Change) {
		m := sse.Message{Event: "changed", Data: map[string]bool{"changed": true}}
		hub.Publish(c.TenantID, m)                                  // panel del negocio
		hub.Publish(api.CustomerTopic(c.TenantID, c.CustomerID), m) // celular del cliente
	})
	h := api.New(database, auth.TokensFromEnv(), hub, config.Must("CATALOG_URL"),
		config.String("RESERVATIONS_URL", "http://reservations-service:8000"),
		config.String("PROMOS_URL", "http://promos-service:8000"))
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
