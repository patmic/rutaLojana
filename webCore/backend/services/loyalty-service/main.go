package main

import (
	"localidad/backend/services/loyalty-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/notify"
	"localidad/backend/shared/sse"
	"localidad/backend/shared/telemetry"
)

const service = "loyalty-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	hub := sse.NewHub(ctx)
	h := api.New(database, auth.TokensFromEnv(), hub, config.Must("ORDERS_URL"))
	h.Start(ctx)
	go notify.Listen(ctx, database, "orders_changed", func(c notify.Change) {
		if c.Status == "paid" && c.CustomerID != "" {
			h.Enqueue(c.TenantID, c.CustomerID)
		}
	})
	go notify.Listen(ctx, database, "loyalty_changed", func(c notify.Change) {
		m := sse.Message{Event: "changed", Data: map[string]bool{"changed": true}}
		hub.Publish(c.TenantID, m)                                  // caja del negocio
		hub.Publish(api.CustomerTopic(c.TenantID, c.CustomerID), m) // celular del cliente
	})
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
