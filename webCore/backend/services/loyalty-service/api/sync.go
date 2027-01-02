package api

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
)

// Las estrellas de los pedidos salen de orders-service. Se piden dos veces: cuando
// la base avisa que un pedido se pagó y cuando el cliente abre su tarjeta. Si el
// aviso se pierde, la segunda lo completa; un pedido nunca suma dos veces.

type paidOrder struct {
	ID           string    `json:"order_id"`
	Number       int       `json:"order_number"`
	CustomerName string    `json:"customer_name"`
	Total        float64   `json:"total"`
	PaidAt       time.Time `json:"paid_at"`
}

// Enqueue pide sumar los pedidos pagados de un cliente sin frenar a quien avisa.
func (a *API) Enqueue(tenantID, customerID string) {
	select {
	case a.syncs <- [2]string{tenantID, customerID}:
	default:
	}
}

func (a *API) Start(ctx context.Context) {
	for range 4 {
		go func() {
			for {
				select {
				case <-ctx.Done():
					return
				case s := <-a.syncs:
					a.sync(ctx, s[0], s[1])
				}
			}
		}()
	}
}

func (a *API) sync(ctx context.Context, tenantID, customerID string) {
	if err := a.earn(ctx, tenantID, customerID); err != nil && ctx.Err() == nil {
		slog.WarnContext(ctx, "no se pudieron sumar las estrellas; se reintenta al abrir la tarjeta", "tenant_id", tenantID, "error", err.Error())
	}
}

func (a *API) earn(ctx context.Context, tenantID, customerID string) error {
	scope := db.Scope{TenantID: tenantID, Actor: "loyalty-service"}
	var s settings
	err := a.db.Tx(ctx, scope, func(tx pgx.Tx) (err error) {
		s, err = loadSettings(ctx, tx)
		return err
	})
	if err != nil || !s.IsActive {
		return err
	}
	orders, err := a.paid(ctx, tenantID, customerID, s.ActiveSince)
	if err != nil || len(orders) == 0 {
		return err
	}
	return a.db.Tx(ctx, scope, func(tx pgx.Tx) error {
		if err := lock(ctx, tx, tenantID, customerID); err != nil {
			return err
		}
		if err := join(ctx, tx, tenantID, customerID, orders[len(orders)-1].CustomerName); err != nil {
			return err
		}
		batch := &pgx.Batch{}
		for _, o := range orders {
			if n := s.stamps(o.Total); n > 0 {
				batch.Queue(`INSERT INTO loyalty.movements (tenant_id, customer_id, delta, reason, detail, order_id, actor, created_at)
					VALUES ($1, $2, $3, 'order', $4, $5, 'loyalty-service', $6)
					ON CONFLICT (tenant_id, order_id) WHERE order_id IS NOT NULL DO NOTHING`,
					tenantID, customerID, n, fmt.Sprintf("Pedido #%d", o.Number), o.ID, o.PaidAt)
			}
		}
		return tx.SendBatch(ctx, batch).Close()
	})
}

func (a *API) paid(ctx context.Context, tenantID, customerID string, since time.Time) ([]paidOrder, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.ordersURL+"/internal/tenants/"+url.PathEscape(tenantID)+
		"/customers/"+url.PathEscape(customerID)+"/paid?since="+url.QueryEscape(since.UTC().Format(time.RFC3339Nano)), nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set(httpx.TraceHeader, logging.FromContext(ctx).TraceID)
	req.Header.Set(httpx.TenantHeader, tenantID)
	res, err := a.client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("orders-service respondió %d", res.StatusCode)
	}
	var out []paidOrder
	return out, json.NewDecoder(res.Body).Decode(&out)
}
