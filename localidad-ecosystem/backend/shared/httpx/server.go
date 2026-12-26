package httpx

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"localidad/backend/shared/telemetry"
)

// NewRouter arma la base común: /health y /metrics quedan fuera de los logs y
// la telemetría para no llenarlos de ruido.
func NewRouter(service string, health func(context.Context) error, report func(telemetry.Event), routes func(chi.Router)) chi.Router {
	root := chi.NewRouter()
	root.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		if health != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			defer cancel()
			if err := health(ctx); err != nil {
				JSON(w, http.StatusServiceUnavailable, map[string]string{"status": "error", "service": service})
				return
			}
		}
		JSON(w, http.StatusOK, map[string]string{"status": "ok", "service": service})
	})
	root.Handle("/metrics", promhttp.Handler())
	root.Group(func(r chi.Router) {
		r.Use(Trace, Observe(service, report), Recover)
		routes(r)
	})
	root.NotFound(func(w http.ResponseWriter, r *http.Request) {
		WriteError(w, r, NotFound("La ruta no existe."))
	})
	root.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		WriteError(w, r, NewError(http.StatusMethodNotAllowed, "method_not_allowed", "Método no permitido."))
	})
	return root
}

// SignalContext se cancela con Ctrl+C o con "docker stop".
func SignalContext() (context.Context, context.CancelFunc) {
	return signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
}

// Serve atiende hasta que se cancela ctx y luego termina las peticiones en curso.
// No hay WriteTimeout porque cortaría las conexiones SSE.
func Serve(ctx context.Context, h http.Handler) {
	srv := &http.Server{
		Addr: ":8000", Handler: h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		IdleTimeout:       90 * time.Second,
	}
	go func() {
		<-ctx.Done()
		stop, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(stop)
		_ = srv.Close()
	}()
	slog.Info("servicio listo", "addr", srv.Addr)
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		slog.Error("el servidor se detuvo", "error", err.Error())
		os.Exit(1)
	}
}
