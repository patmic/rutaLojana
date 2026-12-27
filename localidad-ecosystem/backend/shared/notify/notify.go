// Package notify escucha los NOTIFY de PostgreSQL.
package notify

import (
	"context"
	"encoding/json"
	"log/slog"
	"time"

	"localidad/backend/shared/db"
)

type Change struct {
	TenantID   string `json:"tenant_id"`
	CustomerID string `json:"customer_id"`
	Status     string `json:"status"`
}

// Listen llama a fn por cada aviso y se reconecta si pierde la conexión.
func Listen(ctx context.Context, d *db.DB, channel string, fn func(Change)) {
	for ctx.Err() == nil {
		if err := listen(ctx, d, channel, fn); err != nil && ctx.Err() == nil {
			slog.Error("se perdió la escucha de PostgreSQL; reintentando", "channel", channel, "error", err.Error())
			time.Sleep(2 * time.Second)
		}
	}
}

func listen(ctx context.Context, d *db.DB, channel string, fn func(Change)) error {
	pooled, err := d.Pool.Acquire(ctx)
	if err != nil {
		return err
	}
	conn := pooled.Hijack()
	defer conn.Close(context.Background())
	if _, err := conn.Exec(ctx, "LISTEN "+channel); err != nil {
		return err
	}
	for {
		n, err := conn.WaitForNotification(ctx)
		if err != nil {
			return err
		}
		var c Change
		if json.Unmarshal([]byte(n.Payload), &c) == nil {
			fn(c)
		}
	}
}
