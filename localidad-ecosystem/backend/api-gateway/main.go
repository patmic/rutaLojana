package main

import (
	"localidad/backend/api-gateway/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/telemetry"
)

const service = "api-gateway"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	g := api.New(ctx, auth.TokensFromEnv(), api.Config{
		TenantAuthURL:    config.Must("TENANT_AUTH_URL"),
		CatalogURL:       config.Must("CATALOG_URL"),
		PromosURL:        config.Must("PROMOS_URL"),
		ReservationsURL:  config.Must("RESERVATIONS_URL"),
		OrdersURL:        config.Must("ORDERS_URL"),
		ObservabilityURL: config.Must("OBSERVABILITY_URL"),
		AllowOrigins:     config.List("CORS_ALLOW_ORIGINS"),
		AllowOriginRegex: config.String("CORS_ALLOW_ORIGIN_REGEX", ""),
		RatePerMinute:    config.Int("RATE_LIMIT_PER_MINUTE", 600),
		LoginPerMinute:   config.Int("LOGIN_RATE_LIMIT_PER_MINUTE", 10),
	})
	httpx.Serve(ctx, httpx.NewRouter(service, nil, reporter.Report, g.Routes))
}
