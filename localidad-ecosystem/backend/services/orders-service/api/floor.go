package api

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- La cuenta de la mesa --------------------------------------------------------------
//
// Una mesa no es un registro: son sus pedidos abiertos. Por eso cobrar, mover y descontar
// reciben varios pedidos y se aplican a todos o a ninguno.

const maxTogether = 40

// orderHead es lo que hace falta para decidir si un pedido se puede tocar.
type orderHead struct {
	ID       string  `db:"order_id"`
	Number   int     `db:"order_number"`
	Status   string  `db:"status"`
	Mode     string  `db:"mode"`
	Table    *string `db:"table_label"`
	Subtotal float64 `db:"subtotal"`
	Discount float64 `db:"discount"`
	CouponID *string `db:"coupon_id"`
}

// lock reserva los pedidos para esta transacción, en orden de llegada: dos meseros que
// cobran la misma mesa a la vez no la cobran dos veces.
func lock(ctx context.Context, tx pgx.Tx, ids []string) ([]orderHead, error) {
	if len(ids) == 0 || len(ids) > maxTogether {
		return nil, httpx.Invalid("Elige al menos un pedido.")
	}
	unique := make([]string, len(ids))
	for i, id := range ids {
		unique[i] = strings.ToLower(id)
	}
	slices.Sort(unique)
	heads, err := db.List[orderHead](ctx, tx, `SELECT order_id::text, order_number, status, mode, table_label, (total + discount)::float8 AS subtotal,
		discount::float8 AS discount, coupon_id::text
		FROM orders.orders WHERE order_id = ANY($1::uuid[]) ORDER BY order_number FOR UPDATE`, ids)
	if err == nil && len(heads) != len(slices.Compact(unique)) {
		return nil, pgx.ErrNoRows
	}
	return heads, err
}

func conflict(code, message string) error { return httpx.NewError(http.StatusConflict, code, message) }

// editable dice por qué no se puede cambiar un pedido, o nil.
func (o orderHead) editable() error {
	switch o.Status {
	case "payment":
		return conflict("qr_visible", fmt.Sprintf("El cliente está viendo el QR del pedido %d con el total anterior. Quítalo primero.", o.Number))
	case "paid", "cancelled":
		return conflict("order_closed", fmt.Sprintf("El pedido %d ya está cerrado.", o.Number))
	}
	return nil
}

func note(ctx context.Context, tx pgx.Tx, r *http.Request, order, step, detail string) error {
	_, err := tx.Exec(ctx, `INSERT INTO orders.order_log (tenant_id, order_id, step, actor, detail) VALUES ($1, $2, $3, $4, $5)`,
		auth.Tenant(r), order, step, actor(auth.From(r.Context())), detail)
	return err
}

func together(ctx context.Context, tx pgx.Tx, ids []string) ([]Order, error) {
	return db.List[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE order_id = ANY($1::uuid[]) ORDER BY order_number`, ids)
}

// charge cobra uno o varios pedidos con la misma forma de pago.
func (a *API) charge(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs []string `json:"order_ids"`
		payInput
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
			switch o.Status {
			case "pending":
				return nil, conflict("order_pending", fmt.Sprintf("Falta confirmar el pedido %d. Confírmalo o cancélalo antes de cobrar.", o.Number))
			case "paid", "cancelled":
				return nil, conflict("order_closed", fmt.Sprintf("El pedido %d ya está cerrado. Actualiza la pantalla.", o.Number))
			}
		}
		due, err := together(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		totals := make([]float64, len(due))
		for i, o := range due {
			totals[i] = o.Total
		}
		how, err := in.spread(totals)
		if err != nil {
			return nil, err
		}
		for i, o := range due {
			if _, err := tx.Exec(ctx, `UPDATE orders.orders SET status = 'paid', payment_method = $2, pay_split = $3 WHERE order_id = $1`,
				o.ID, how[i].Method, how[i].Split); err != nil {
				return nil, err
			}
		}
		return together(ctx, tx, in.OrderIDs)
	})
}

// move pasa pedidos a otra mesa.
func (a *API) move(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs   []string `json:"order_ids"`
		TableLabel string   `json:"table_label"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.TableLabel = strings.TrimSpace(in.TableLabel); in.TableLabel == "" || utf8.RuneCountInString(in.TableLabel) > 20 {
		return httpx.Invalid("Elige la mesa nueva.")
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Order, error) {
		heads, err := lock(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		for _, o := range heads {
			if o.Status == "cancelled" || o.Mode != "dine_in" {
				return nil, conflict("order_closed", fmt.Sprintf("El pedido %d no se sirve en una mesa.", o.Number))
			}
			from := "sin mesa"
			if o.Table != nil {
				from = *o.Table
			}
			if from == in.TableLabel {
				continue
			}
			if err := note(ctx, tx, r, o.ID, "moved", "De "+from+" a "+in.TableLabel); err != nil {
				return nil, err
			}
		}
		if _, err := tx.Exec(ctx, `UPDATE orders.orders SET table_label = $2 WHERE order_id = ANY($1::uuid[])`, in.OrderIDs, in.TableLabel); err != nil {
			return nil, err
		}
		return together(ctx, tx, in.OrderIDs)
	})
}

// spread reparte un descuento entre los pedidos, sin que ninguno quede bajo cero.
func spread(subtotals []int64, amount int64) []int64 {
	out := make([]int64, len(subtotals))
	for i, s := range subtotals {
		out[i] = min(s, amount)
		amount -= out[i]
	}
	return out
}

// setDiscount fija el descuento de uno o varios pedidos. Cero lo quita.
func (a *API) setDiscount(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs []string `json:"order_ids"`
		Amount   float64  `json:"amount"`
		Reason   string   `json:"reason"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Reason = strings.TrimSpace(in.Reason)
	amount := toCents(in.Amount)
	if amount < 0 || utf8.RuneCountInString(in.Reason) > 120 || (amount > 0 && in.Reason == "") {
		return httpx.Invalid("Escribe cuánto descuentas y por qué.")
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Order, error) {
		heads, err := lock(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		return cut(ctx, tx, r, heads, amount, in.Reason, nil)
	})
}

// cut deja ese descuento en los pedidos ya reservados con lock. Si no viene de un cupón, suelta
// el que tuvieran: esa persona lo puede volver a usar.
func cut(ctx context.Context, tx pgx.Tx, r *http.Request, heads []orderHead, amount int64, why string, coupon *string) ([]Order, error) {
	ids, subtotals, sum := make([]string, len(heads)), make([]int64, len(heads)), int64(0)
	for i, o := range heads {
		if err := o.editable(); err != nil {
			return nil, err
		}
		ids[i], subtotals[i] = o.ID, toCents(o.Subtotal)
		sum += subtotals[i]
	}
	if amount > sum {
		return nil, httpx.Invalid("El descuento no puede ser mayor que la cuenta.")
	}
	for i, part := range spread(subtotals, amount) {
		reason, detail := "", "Sin descuento"
		if part > 0 {
			reason, detail = why, fmt.Sprintf("$%d,%02d: %s", part/100, part%100, why)
		}
		tag, err := tx.Exec(ctx, `UPDATE orders.orders SET discount = $2::float8, discount_reason = $3, total = $4::float8
			WHERE order_id = $1 AND (discount <> $2::float8::numeric OR discount_reason <> $3)`,
			ids[i], float64(part)/100, reason, float64(subtotals[i]-part)/100)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() > 0 {
			if err := note(ctx, tx, r, ids[i], "discounted", detail); err != nil {
				return nil, err
			}
		}
	}
	if _, err := tx.Exec(ctx, `UPDATE orders.orders SET coupon_id = $2::uuid WHERE order_id = ANY($1::uuid[])
		AND coupon_id IS DISTINCT FROM $2::uuid`, ids, coupon); err != nil {
		return nil, err
	}
	return together(ctx, tx, ids)
}

type itemQuantity struct {
	ID       int64  `json:"item_id" db:"item_id"`
	Name     string `json:"-" db:"name"`
	Quantity int    `json:"quantity" db:"quantity"`
}

// editItems corrige un pedido ya enviado: baja cantidades o quita platos. Lo que se
// agrega es un pedido nuevo de la misma mesa, para que la cocina lo vea entrar.
func (a *API) editItems(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Items []itemQuantity `json:"items"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out Order, err error) {
		heads, err := lock(ctx, tx, []string{id})
		if err != nil {
			return out, err
		}
		if err := heads[0].editable(); err != nil {
			return out, err
		}
		now, err := db.List[itemQuantity](ctx, tx, `SELECT item_id, name, quantity FROM orders.order_items WHERE order_id = $1 ORDER BY item_id`, id)
		if err != nil {
			return out, err
		}
		left, changes := 0, []string{}
		for _, it := range now {
			want := it.Quantity
			if i := slices.IndexFunc(in.Items, func(x itemQuantity) bool { return x.ID == it.ID }); i >= 0 {
				want = in.Items[i].Quantity
			}
			if want < 0 || want > it.Quantity {
				return out, httpx.Invalid("Aquí solo se quita. Para agregar, toma otro pedido en la misma mesa.")
			}
			left += want
			if want == it.Quantity {
				continue
			}
			changes = append(changes, fmt.Sprintf("Quitó %d × %s", it.Quantity-want, it.Name))
			sql, args := `DELETE FROM orders.order_items WHERE item_id = $1`, []any{it.ID}
			if want > 0 {
				sql, args = `UPDATE orders.order_items SET quantity = $2 WHERE item_id = $1`, []any{it.ID, want}
			}
			if _, err := tx.Exec(ctx, sql, args...); err != nil {
				return out, err
			}
		}
		if left == 0 {
			return out, conflict("order_empty", "El pedido se quedaría vacío. Cancélalo y di por qué.")
		}
		if len(changes) > 0 {
			// Un cupón se calculó con lo que había antes: se suelta, y al cobrar sale otra vez con su valor nuevo.
			if c := heads[0].CouponID; c != nil {
				if _, err := tx.Exec(ctx, `UPDATE orders.orders SET total = total + discount, discount = 0, discount_reason = '', coupon_id = NULL
					WHERE coupon_id = $1 AND status IN ('pending', 'confirmed')`, *c); err != nil {
					return out, err
				}
				if err := note(ctx, tx, r, id, "discounted", "Se quitó el cupón al corregir el pedido"); err != nil {
					return out, err
				}
			}
			// El descuento nunca pasa de lo que queda en la cuenta.
			if _, err := tx.Exec(ctx, `UPDATE orders.orders o SET discount = least(o.discount, s.sum), total = s.sum - least(o.discount, s.sum)
				FROM (SELECT sum(quantity * unit_price) AS sum FROM orders.order_items WHERE order_id = $1) s WHERE o.order_id = $1`, id); err != nil {
				return out, err
			}
			if err := note(ctx, tx, r, id, "edited", strings.Join(changes, ", ")); err != nil {
				return out, err
			}
		}
		return db.One[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE order_id = $1`, id)
	})
}

// setInvoice guarda los datos para la factura. También sirve después de cobrar, porque
// muchos la piden al final.
func (a *API) setInvoice(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Invoice *Invoice `json:"invoice"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.Invoice.validate(); err != nil {
		return err
	}
	return a.update(w, r, `UPDATE orders.orders SET invoice = $2 WHERE order_id = $1 AND status <> 'cancelled'`, chi.URLParam(r, "id"), in.Invoice)
}

// callStaff es el botón del cliente: llama al mesero o pide la cuenta.
func (a *API) callStaff(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Kind string `json:"kind"`
		// Al pedir la cuenta: una sola ("together") o cada quien lo suyo ("each").
		BillMode *string `json:"bill_mode"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Kind != "waiter" && in.Kind != "bill" {
		return httpx.Invalid("Puedes llamar al mesero o pedir la cuenta.")
	}
	if in.BillMode != nil && *in.BillMode != "together" && *in.BillMode != "each" {
		return httpx.Invalid("La cuenta puede ser una sola, o cada quien lo suyo.")
	}
	// Repetir el mismo llamado no cambia la hora: cuenta desde el primero.
	return a.update(w, r, `UPDATE orders.orders SET called_at = CASE WHEN call IS NOT DISTINCT FROM $3 THEN called_at ELSE now() END, call = $3,
		bill_mode = coalesce($4, bill_mode)
		WHERE order_id = $1 AND customer_id = $2 AND mode = 'dine_in' AND status IN ('pending', 'confirmed', 'payment')`,
		chi.URLParam(r, "id"), auth.From(r.Context()).Subject, in.Kind, in.BillMode)
}

func (a *API) attend(w http.ResponseWriter, r *http.Request) error {
	return a.update(w, r, `UPDATE orders.orders SET call = NULL, called_at = NULL WHERE order_id = $1`, chi.URLParam(r, "id"))
}
