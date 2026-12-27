package httpx

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"runtime/debug"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"localidad/backend/shared/logging"
	"localidad/backend/shared/telemetry"
)

const (
	TraceHeader  = "X-Trace-ID"
	TenantHeader = "X-Tenant-ID"
)

var (
	// 32 dígitos hexadecimales, el mismo formato de trace-id de OpenTelemetry.
	traceRe  = regexp.MustCompile(`^[0-9a-f]{32}$`)
	tenantRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{1,61}[a-z0-9])$`)

	requests = promauto.NewCounterVec(prometheus.CounterOpts{
		Name: "http_requests_total", Help: "Peticiones HTTP atendidas.",
	}, []string{"method", "route", "status"})
	latency = promauto.NewHistogramVec(prometheus.HistogramOpts{
		Name: "http_request_duration_seconds", Help: "Duración de las peticiones HTTP.",
		Buckets: prometheus.DefBuckets,
	}, []string{"method", "route"})
)

func ValidTenantID(id string) bool { return tenantRe.MatchString(id) }

func NewTraceID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Trace acepta el X-Trace-ID recibido o crea uno, y lo devuelve en la respuesta.
func Trace(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get(TraceHeader)
		if !traceRe.MatchString(id) {
			id = NewTraceID()
		}
		r.Header.Set(TraceHeader, id)
		w.Header().Set(TraceHeader, id)
		meta := &logging.Meta{TraceID: id}
		if t := r.Header.Get(TenantHeader); ValidTenantID(t) {
			meta.TenantID = t
		}
		next.ServeHTTP(w, r.WithContext(logging.WithMeta(r.Context(), meta)))
	})
}

func Recover(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if v := recover(); v != nil {
				if v == http.ErrAbortHandler {
					panic(v)
				}
				slog.ErrorContext(r.Context(), "pánico", "error", fmt.Sprint(v), "stack", string(debug.Stack()))
				WriteError(w, r, fmt.Errorf("pánico: %v", v))
			}
		}()
		next.ServeHTTP(w, r)
	})
}

// noise dice qué peticiones no aportan al panel de monitoreo: las consultas
// previas de CORS y las que hacen el propio monitoreo y las tareas internas. Un
// fallo en ellas sigue quedando en el log y en Prometheus.
func noise(r *http.Request) bool {
	p := r.URL.Path
	return r.Method == http.MethodOptions || p == "/api/telemetry" || p == "/internal/domains" ||
		strings.HasPrefix(p, "/api/monitoring/")
}

// Observe registra cada petición en el log, en Prometheus y en observability-service.
func Observe(service string, report func(telemetry.Event)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)

			status := ww.Status()
			if status == 0 {
				status = http.StatusOK
			}
			route := chi.RouteContext(r.Context()).RoutePattern()
			if route == "" {
				route = "sin_ruta"
			}
			elapsed := time.Since(start)
			requests.WithLabelValues(r.Method, route, strconv.Itoa(status)).Inc()
			// Una conexión SSE dura minutos: mediría la visita, no la latencia.
			if ww.Header().Get("Content-Type") == "text/event-stream" {
				return
			}
			latency.WithLabelValues(r.Method, route).Observe(elapsed.Seconds())

			ms := float64(elapsed.Microseconds()) / 1000
			level, lvl := "info", slog.LevelInfo
			switch {
			case status >= 500:
				level, lvl = "error", slog.LevelError
			case status >= 400:
				level, lvl = "warning", slog.LevelWarn
			}
			slog.Log(r.Context(), lvl, "petición", "method", r.Method, "path", r.URL.Path,
				"status", status, "duration_ms", ms)
			// Una carta tiene decenas de fotos: solo interesan las que fallan.
			photo := status < 400 && strings.HasPrefix(r.URL.Path, MediaPath)
			if report != nil && !noise(r) && !photo {
				meta := logging.FromContext(r.Context())
				report(telemetry.Event{
					TenantID: meta.TenantID, TraceID: meta.TraceID, Source: "backend", Module: service,
					Kind: "request", Level: level, Message: r.Method + " " + r.URL.Path,
					DurationMs: &ms, HTTPStatus: &status, OccurredAt: start.UTC(),
				})
			}
		})
	}
}
