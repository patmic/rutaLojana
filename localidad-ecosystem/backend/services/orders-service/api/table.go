package api

import (
	"context"
	"fmt"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- La mesa compartida -------------------------------------------------------------------
//
// En una mesa cada persona pide desde su teléfono, y todas ven qué pidió quién y cuánto va.
// Lo ve solo quien tiene un pedido abierto ahí que el negocio ya confirmó: cualquiera puede
// escribir un número de mesa desde su casa. De los demás se ve solo el primer nombre.

type tableItem struct {
	Name     string   `json:"name"`
	Quantity int      `json:"quantity"`
	Options  []string `json:"options"`
}

type tablePerson struct {
	Name  string      `json:"name" db:"name"`
	Mine  bool        `json:"mine" db:"mine"`
	Total float64     `json:"total" db:"total"`
	Due   float64     `json:"due" db:"due"` // lo que falta pagar
	Items []tableItem `json:"items" db:"items"`
}

type sharedTable struct {
	Table  string        `json:"table"`
	People []tablePerson `json:"people"`
}

func (a *API) sharedTable(w http.ResponseWriter, r *http.Request) error {
	id, me := chi.URLParam(r, "id"), auth.From(r.Context()).Subject
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out sharedTable, err error) {
		var place *string
		var here bool
		// Un pedido viejo no abre la mesa de quienes se sentaron después.
		if err = tx.QueryRow(ctx, `SELECT table_label, location_id::text, EXISTS (SELECT 1 FROM orders.orders m WHERE m.customer_id = $2
				AND m.table_label = o.table_label AND m.location_id IS NOT DISTINCT FROM o.location_id AND m.status <> 'pending' AND m.`+atTheTable+`)
			FROM orders.orders o WHERE order_id = $1 AND customer_id = $2 AND mode = 'dine_in' AND table_label IS NOT NULL AND `+atTheTable, id, me).
			Scan(&out.Table, &place, &here); err != nil {
			return out, err
		}
		out.People, err = db.List[tablePerson](ctx, tx, `WITH o AS (SELECT * FROM orders.orders WHERE mode = 'dine_in' AND table_label = $1
				AND location_id IS NOT DISTINCT FROM $2::uuid AND scheduled_for IS NULL AND ($4 OR customer_id = $3::uuid) AND `+atTheTable+`)
			SELECT CASE WHEN customer_id IS NULL THEN 'Con el mesero' ELSE split_part(min(customer_name), ' ', 1) END AS name,
				coalesce(customer_id = $3::uuid, false) AS mine, sum(total)::float8 AS total,
				coalesce(sum(total) FILTER (WHERE status <> 'paid'), 0)::float8 AS due,
				(SELECT coalesce(jsonb_agg(jsonb_build_object('name', i.name, 'quantity', i.quantity,
						'options', (SELECT coalesce(jsonb_agg(x ->> 'choice'), '[]') FROM jsonb_array_elements(i.options) x)) ORDER BY i.item_id), '[]')
					FROM orders.order_items i WHERE i.order_id = ANY (array_agg(o.order_id))) AS items
			FROM o GROUP BY customer_id ORDER BY min(created_at)`, out.Table, place, me, here)
		return out, err
	})
}

// claimOrders pasa a la cuenta lo que esa persona pidió antes con solo su nombre: al entrar
// no lo pierde de vista, y también le suma premios.
func (a *API) claimOrders(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		GuestToken string `json:"guest_token"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	me := auth.From(r.Context())
	guest, err := a.tokens.Parse(in.GuestToken)
	if err != nil || !guest.Guest || guest.TenantID != auth.Tenant(r) || me.Guest {
		return httpx.Invalid("Ese pedido ya no se puede pasar a tu cuenta.")
	}
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `UPDATE orders.orders SET customer_id = $1, is_guest = false WHERE customer_id = $2 AND is_guest`, me.Subject, guest.Subject)
		return err
	})
	if err == nil {
		w.WriteHeader(http.StatusNoContent)
	}
	return err
}

// leaveTable desocupa la mesa de esos pedidos, o deshace haberlo hecho.
func (a *API) leaveTable(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs []string `json:"order_ids"`
		Left     bool     `json:"left"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Order, error) {
		heads, err := lock(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		for _, o := range heads {
			if in.Left && o.Status != "paid" && o.Status != "cancelled" {
				return nil, conflict("order_unpaid", fmt.Sprintf("Falta cobrar el pedido %d. Cóbralo o cancélalo antes de desocupar la mesa.", o.Number))
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE orders.orders SET left_at = CASE WHEN $2 THEN now() END WHERE order_id = ANY($1::uuid[])`, in.OrderIDs, in.Left); err != nil {
			return nil, err
		}
		return together(ctx, tx, in.OrderIDs)
	})
}

// stillSeated: terminó de comer o está en eso. Si nadie lo marca, a las tres horas se da por ido.
const stillSeated = `(mode = 'dine_in' AND table_label IS NOT NULL AND status = 'paid' AND kitchen_status = 'delivered'
	AND left_at IS NULL AND coalesce(greatest(delivered_at, paid_at) > now() - interval '3 hours' AND delivered_at IS NOT NULL, false))`

// Sigue en la mesa: no se canceló, y falta pagarlo o servirlo. Pasadas unas horas ya no.
const atTheTable = `status <> 'cancelled' AND NOT (status = 'paid' AND kitchen_status = 'delivered') AND created_at > now() - interval '8 hours'`
