package api

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/db"
	"localidad/backend/shared/sse"
)

// Con menos eventos, un solo error dispararía una alerta.
const minEventsForAlert = 10

var client = &http.Client{Timeout: 5 * time.Second}

func (a *API) Start(ctx context.Context) {
	go every(ctx, 2*time.Second, func() {
		if !a.hub.Active() {
			return
		}
		if s, err := a.snapshot(ctx); err == nil {
			a.hub.Publish(topic, sse.Message{Event: "snapshot", Data: s})
		} else {
			slog.Error("no se pudo calcular el estado", "error", err.Error())
		}
	})
	go every(ctx, 10*time.Second, func() {
		if err := a.evaluateAlerts(ctx); err != nil {
			slog.Error("no se pudieron evaluar las alertas", "error", err.Error())
		}
	})
	go every(ctx, time.Hour, func() {
		_ = a.db.Tx(ctx, asSuper, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `DELETE FROM observability.events WHERE received_at < now() - interval '7 days'`)
			return err
		})
	})
	go a.pushToLoki(ctx)
}

func every(ctx context.Context, d time.Duration, fn func()) {
	t := time.NewTicker(d)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			fn()
		}
	}
}

const alertCols = `alert_id, tenant_id, module, error_rate, threshold, opened_at, resolved_at`

func (a *API) evaluateAlerts(ctx context.Context) error {
	var opened, resolved []Alert
	err := a.db.Tx(ctx, asSuper, func(tx pgx.Tx) (err error) {
		if opened, err = db.List[Alert](ctx, tx, `WITH s AS (`+statsSQL+`)
			INSERT INTO observability.alerts (tenant_id, module, error_rate, threshold)
			SELECT tenant_id, module, sum(errors)::float8 / sum(total), $2 FROM s
			GROUP BY tenant_id, module HAVING sum(total) >= $3 AND sum(errors)::float8 / sum(total) > $2
			ON CONFLICT DO NOTHING RETURNING `+alertCols, a.cfg.Window, a.cfg.Threshold, minEventsForAlert); err != nil {
			return err
		}
		resolved, err = db.List[Alert](ctx, tx, `WITH s AS (`+statsSQL+`), rates AS (
				SELECT tenant_id, module, sum(errors)::float8 / sum(total) AS rate FROM s GROUP BY tenant_id, module)
			UPDATE observability.alerts al SET resolved_at = now()
			WHERE resolved_at IS NULL AND NOT EXISTS (SELECT 1 FROM rates r
				WHERE r.tenant_id IS NOT DISTINCT FROM al.tenant_id AND r.module = al.module AND r.rate > $2)
			RETURNING `+alertCols, a.cfg.Window, a.cfg.Threshold)
		return err
	})
	if err != nil {
		return err
	}
	for _, al := range opened {
		slog.Warn("alerta abierta", "tenant_id", al.TenantID, "module", al.Module, "error_rate", al.ErrorRate)
		a.notify("opened", al)
	}
	for _, al := range resolved {
		slog.Info("alerta resuelta", "tenant_id", al.TenantID, "module", al.Module)
		a.notify("resolved", al)
	}
	return nil
}

func (a *API) notify(state string, al Alert) {
	if a.cfg.WebhookURL == "" {
		return
	}
	body, _ := json.Marshal(map[string]any{"state": state, "alert": al})
	go func() {
		res, err := client.Post(a.cfg.WebhookURL, "application/json", bytes.NewReader(body))
		if err != nil {
			slog.Error("falló el aviso de la alerta", "error", err.Error())
			return
		}
		res.Body.Close()
	}()
}

type lokiStream struct {
	Stream map[string]string `json:"stream"`
	Values [][2]string       `json:"values"`
}

// pushToLoki usa etiquetas de pocos valores; el negocio y la traza van dentro
// de la línea para no multiplicar los índices.
func (a *API) pushToLoki(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case events := <-a.loki:
			if a.cfg.LokiURL == "" {
				continue
			}
			streams := make([]lokiStream, 0, len(events))
			for _, e := range events {
				line, _ := json.Marshal(e)
				streams = append(streams, lokiStream{
					Stream: map[string]string{"service": e.Module, "source": e.Source, "level": e.Level},
					Values: [][2]string{{nanos(e.ReceivedAt), string(line)}},
				})
			}
			body, _ := json.Marshal(map[string]any{"streams": streams})
			res, err := client.Post(a.cfg.LokiURL+"/loki/api/v1/push", "application/json", bytes.NewReader(body))
			if err != nil {
				slog.Warn("Loki no responde", "error", err.Error())
				continue
			}
			if res.StatusCode >= 300 {
				msg, _ := io.ReadAll(io.LimitReader(res.Body, 300))
				slog.Warn("Loki rechazó los logs", "status", res.StatusCode, "error", string(msg))
			}
			res.Body.Close()
		}
	}
}
