package main

import (
	"log/slog"
	"os"
	"strings"
	"time"

	"localidad/backend/services/tenant-auth-service/api"
	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
	"localidad/backend/shared/telemetry"
)

const service = "tenant-auth-service"

func main() {
	logging.Setup(service, config.String("LOG_LEVEL", "INFO"))
	ctx, stop := httpx.SignalContext()
	defer stop()
	database := db.Open(ctx)
	defer database.Pool.Close()
	h := api.New(database, auth.TokensFromEnv(), time.Duration(config.Int("JWT_TTL_MINUTES", 60))*time.Minute, api.Mailer{
		Addr: config.Must("SMTP_ADDR"), From: config.Must("SMTP_FROM"),
		User: config.String("SMTP_USER", ""), Password: config.String("SMTP_PASSWORD", ""),
	}, api.NewGoogle(config.String("GOOGLE_CLIENT_ID", "")), strings.Fields(config.String("CUSTOMER_DATA_URLS", ""))...)

	demo := ""
	if config.String("SEED_DEMO_DATA", "false") == "true" {
		demo = config.String("DEMO_ADMIN_PASSWORD", "")
	}
	if err := h.Bootstrap(ctx, config.Must("SUPERADMIN_EMAIL"), config.Must("SUPERADMIN_PASSWORD"), demo); err != nil {
		slog.Error("no se pudieron crear las cuentas iniciales", "error", err.Error())
		os.Exit(1)
	}
	reporter := telemetry.NewReporter(ctx, config.Must("OBSERVABILITY_URL"))
	httpx.Serve(ctx, httpx.NewRouter(service, database.Health, reporter.Report, h.Routes))
}
