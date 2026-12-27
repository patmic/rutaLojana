// Package api recibe la telemetría, calcula el estado de cada módulo, abre
// alertas y transmite todo en vivo al panel de monitoreo.
package api

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/sse"
	"localidad/backend/shared/telemetry"
)

type Config struct {
	Threshold  float64
	Window     int
	WebhookURL string
	LokiURL    string
}

type API struct {
	db     *db.DB
	tokens *auth.Tokens
	hub    *sse.Hub
	cfg    Config
	loki   chan []StoredEvent
}

func New(d *db.DB, t *auth.Tokens, h *sse.Hub, c Config) *API {
	return &API{d, t, h, c, make(chan []StoredEvent, 200)}
}

const topic = "monitoring"

var asSuper = db.Scope{Superadmin: true, Actor: "observability-service"}

func (a *API) Routes(r chi.Router) {
	r.Method("POST", "/internal/events", httpx.Handler(a.ingestBackend))
	r.Method("POST", "/api/telemetry", httpx.Handler(a.ingestBrowser))
	r.Method("POST", "/api/demand", httpx.Handler(a.ingestDemand))
	r.With(a.tokens.Authenticate, auth.RequireTenant, auth.RequireManager).Method("GET", "/api/insights", httpx.Handler(a.getInsights))
	r.Route("/api/monitoring", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireRole(auth.Superadmin))
		r.Method("GET", "/snapshot", httpx.Handler(a.getSnapshot))
		r.Method("GET", "/demand", httpx.Handler(a.getNetworkDemand))
		r.Method("GET", "/traces/{trace}", httpx.Handler(a.getTrace))
		r.Get("/stream", a.stream)
	})
}

type StoredEvent struct {
	ID         int64           `json:"event_id" db:"event_id"`
	TenantID   *string         `json:"tenant_id" db:"tenant_id"`
	TraceID    *string         `json:"trace_id" db:"trace_id"`
	Source     string          `json:"source" db:"source"`
	Module     string          `json:"module" db:"module"`
	Kind       string          `json:"kind" db:"kind"`
	Level      string          `json:"level" db:"level"`
	Message    string          `json:"message" db:"message"`
	DurationMs *float64        `json:"duration_ms" db:"duration_ms"`
	HTTPStatus *int            `json:"http_status" db:"http_status"`
	Payload    json.RawMessage `json:"payload" db:"payload"`
	ReceivedAt time.Time       `json:"received_at" db:"received_at"`
}

const eventCols = `event_id, tenant_id, trace_id, source, module, kind, level, message, duration_ms, http_status, payload, received_at`

const maxEvents = 200

var kinds = []string{"request", "js_error", "mf_load", "mf_load_error", "web_vital", "log"}
var levels = []string{"debug", "info", "warning", "error"}

func readEvents(r *http.Request) ([]telemetry.Event, error) {
	body, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, 512<<10))
	if err != nil {
		return nil, httpx.NewError(http.StatusRequestEntityTooLarge, "too_large", "El lote de eventos es demasiado grande.")
	}
	var events []telemetry.Event
	if json.Unmarshal(body, &events) != nil || len(events) > maxEvents {
		return nil, httpx.NewError(http.StatusBadRequest, "bad_request", "Se esperaba un arreglo de hasta 200 eventos.")
	}
	return events, nil
}

func (a *API) ingestBackend(w http.ResponseWriter, r *http.Request) error {
	events, err := readEvents(r)
	if err != nil {
		return err
	}
	return a.store(w, r, events)
}

// ingestBrowser no confía en el cuerpo: el negocio viene del encabezado que
// puso el gateway y el origen siempre es "frontend".
func (a *API) ingestBrowser(w http.ResponseWriter, r *http.Request) error {
	events, err := readEvents(r)
	if err != nil {
		return err
	}
	for i := range events {
		events[i].Source = "frontend"
		events[i].TenantID = r.Header.Get(httpx.TenantHeader)
	}
	return a.store(w, r, events)
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}

func null(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func (a *API) store(w http.ResponseWriter, r *http.Request, events []telemetry.Event) error {
	stored := []StoredEvent{}
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		batch := &pgx.Batch{}
		for _, e := range events {
			if !slices.Contains(kinds, e.Kind) || e.Module == "" {
				continue
			}
			if !slices.Contains(levels, e.Level) {
				e.Level = "info"
			}
			if e.DurationMs != nil && *e.DurationMs < 0 {
				e.DurationMs = nil
			}
			var probe map[string]any
			if len(e.Payload) == 0 || len(e.Payload) > 8<<10 || json.Unmarshal(e.Payload, &probe) != nil || probe == nil {
				e.Payload = json.RawMessage(`{}`)
			}
			if e.OccurredAt.IsZero() {
				e.OccurredAt = time.Now()
			}
			batch.Queue(`INSERT INTO observability.events
				(tenant_id, trace_id, source, module, kind, level, message, duration_ms, http_status, payload, occurred_at)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING `+eventCols,
				null(clip(e.TenantID, 63)), null(clip(e.TraceID, 32)), e.Source, clip(e.Module, 60), e.Kind, e.Level,
				clip(e.Message, 500), e.DurationMs, e.HTTPStatus, e.Payload, e.OccurredAt).
				Query(func(rows pgx.Rows) error {
					row, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[StoredEvent])
					stored = append(stored, row)
					return err
				})
		}
		return tx.SendBatch(r.Context(), batch).Close()
	})
	if err != nil {
		return err
	}
	if len(stored) > 0 {
		a.hub.Publish(topic, sse.Message{Event: "events", Data: stored})
		select {
		case a.loki <- stored:
		default:
		}
	}
	httpx.JSON(w, http.StatusAccepted, map[string]int{"accepted": len(stored)})
	return nil
}

// ---- Lectura ----------------------------------------------------------------

type ModuleStat struct {
	TenantID  *string   `json:"tenant_id" db:"tenant_id"`
	Module    string    `json:"module" db:"module"`
	Source    string    `json:"source" db:"source"`
	Total     int       `json:"total" db:"total"`
	Errors    int       `json:"errors" db:"errors"`
	ErrorRate float64   `json:"error_rate" db:"error_rate"`
	AvgMs     *float64  `json:"avg_ms" db:"avg_ms"`
	P95Ms     *float64  `json:"p95_ms" db:"p95_ms"`
	LastSeen  time.Time `json:"last_seen" db:"last_seen"`
}

type Alert struct {
	ID         int64      `json:"alert_id" db:"alert_id"`
	TenantID   *string    `json:"tenant_id" db:"tenant_id"`
	Module     string     `json:"module" db:"module"`
	ErrorRate  float64    `json:"error_rate" db:"error_rate"`
	Threshold  float64    `json:"threshold" db:"threshold"`
	OpenedAt   time.Time  `json:"opened_at" db:"opened_at"`
	ResolvedAt *time.Time `json:"resolved_at" db:"resolved_at"`
}

type Trace struct {
	TraceID    string    `json:"trace_id" db:"trace_id"`
	TenantID   *string   `json:"tenant_id" db:"tenant_id"`
	Name       string    `json:"name" db:"name"`
	Modules    []string  `json:"modules" db:"modules"`
	Level      string    `json:"level" db:"level"`
	DurationMs *float64  `json:"duration_ms" db:"duration_ms"`
	LastSeen   time.Time `json:"last_seen" db:"last_seen"`
}

type Point struct {
	At     time.Time `json:"at" db:"at"`
	Total  int       `json:"total" db:"total"`
	Errors int       `json:"errors" db:"errors"`
	AvgMs  *float64  `json:"avg_ms" db:"avg_ms"`
}

type Vital struct {
	TenantID *string `json:"tenant_id" db:"tenant_id"`
	Name     string  `json:"name" db:"name"`
	P75      float64 `json:"p75" db:"p75"`
	Samples  int     `json:"samples" db:"samples"`
}

type Snapshot struct {
	GeneratedAt   time.Time     `json:"generated_at"`
	WindowSeconds int           `json:"window_seconds"`
	Threshold     float64       `json:"threshold"`
	Stats         []ModuleStat  `json:"stats"`
	Alerts        []Alert       `json:"alerts"`
	Traces        []Trace       `json:"traces"`
	Series        []Point       `json:"series"`
	Vitals        []Vital       `json:"vitals"`
	Events        []StoredEvent `json:"events"`
}

const statsSQL = `SELECT tenant_id, module, source, count(*)::int AS total,
	(count(*) FILTER (WHERE level = 'error'))::int AS errors,
	(count(*) FILTER (WHERE level = 'error'))::float8 / count(*) AS error_rate,
	avg(duration_ms) FILTER (WHERE kind = 'request') AS avg_ms,
	percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) FILTER (WHERE kind = 'request') AS p95_ms,
	max(received_at) AS last_seen
	FROM observability.events
	WHERE received_at > now() - make_interval(secs => $1) AND kind IN ('request', 'js_error', 'mf_load', 'mf_load_error')
	GROUP BY tenant_id, module, source ORDER BY tenant_id NULLS LAST, module`

func (a *API) snapshot(ctx context.Context) (Snapshot, error) {
	s := Snapshot{GeneratedAt: time.Now(), WindowSeconds: a.cfg.Window, Threshold: a.cfg.Threshold}
	window := a.cfg.Window
	err := a.db.Tx(ctx, asSuper, func(tx pgx.Tx) (err error) {
		if s.Stats, err = db.List[ModuleStat](ctx, tx, statsSQL, window); err != nil {
			return err
		}
		if s.Alerts, err = db.List[Alert](ctx, tx, `SELECT alert_id, tenant_id, module, error_rate, threshold, opened_at, resolved_at
			FROM observability.alerts ORDER BY (resolved_at IS NULL) DESC, opened_at DESC LIMIT 20`); err != nil {
			return err
		}
		// El navegador es el primer tramo; el nombre de la traza sale de ahí.
		if s.Traces, err = db.List[Trace](ctx, tx, `SELECT trace_id, max(tenant_id) AS tenant_id,
			(array_agg(message ORDER BY source DESC, duration_ms DESC NULLS LAST))[1] AS name,
			array_agg(module ORDER BY source DESC, duration_ms DESC NULLS LAST) AS modules,
			CASE WHEN bool_or(level = 'error') THEN 'error' WHEN bool_or(level = 'warning') THEN 'warning' ELSE 'info' END AS level,
			max(duration_ms) AS duration_ms, max(received_at) AS last_seen
			FROM observability.events
			WHERE received_at > now() - make_interval(secs => $1) AND kind = 'request' AND trace_id IS NOT NULL
			GROUP BY trace_id ORDER BY last_seen DESC LIMIT 25`, window); err != nil {
			return err
		}
		if s.Series, err = db.List[Point](ctx, tx, `SELECT date_bin('15 seconds', received_at, 'epoch') AS at, count(*)::int AS total,
			(count(*) FILTER (WHERE level = 'error'))::int AS errors, avg(duration_ms) AS avg_ms
			FROM observability.events WHERE received_at > now() - make_interval(secs => $1) AND kind = 'request'
			GROUP BY 1 ORDER BY 1`, window); err != nil {
			return err
		}
		if s.Vitals, err = db.List[Vital](ctx, tx, `SELECT tenant_id, message AS name,
			percentile_cont(0.75) WITHIN GROUP (ORDER BY (payload->>'value')::float8) AS p75, count(*)::int AS samples
			FROM observability.events
			WHERE received_at > now() - interval '1 day' AND kind = 'web_vital' AND jsonb_typeof(payload->'value') = 'number'
			GROUP BY tenant_id, message ORDER BY message`); err != nil {
			return err
		}
		s.Events, err = db.List[StoredEvent](ctx, tx, `SELECT `+eventCols+` FROM observability.events ORDER BY event_id DESC LIMIT 60`)
		return err
	})
	return s, err
}

func (a *API) getSnapshot(w http.ResponseWriter, r *http.Request) error {
	s, err := a.snapshot(r.Context())
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, s)
	return nil
}

func (a *API) getTrace(w http.ResponseWriter, r *http.Request) error {
	var out []StoredEvent
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) (err error) {
		out, err = db.List[StoredEvent](r.Context(), tx, `SELECT `+eventCols+` FROM observability.events
			WHERE trace_id = $1 ORDER BY source DESC, duration_ms DESC NULLS LAST LIMIT 200`, chi.URLParam(r, "trace"))
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) stream(w http.ResponseWriter, r *http.Request) {
	live, cancel := a.hub.Subscribe(topic)
	defer cancel()
	first, err := a.snapshot(r.Context())
	if err != nil {
		httpx.WriteError(w, r, err)
		return
	}
	ch := make(chan sse.Message, 1)
	ch <- sse.Message{Event: "snapshot", Data: first}
	go func() {
		defer close(ch)
		for {
			select {
			case <-r.Context().Done():
				return
			case m, ok := <-live:
				if !ok {
					return
				}
				select {
				case ch <- m:
				case <-r.Context().Done():
					return
				}
			}
		}
	}()
	sse.Stream(w, r, auth.From(r.Context()).ExpiresAt.Time, ch)
}

func nanos(t time.Time) string { return strconv.FormatInt(t.UnixNano(), 10) }
