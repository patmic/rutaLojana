package api

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/httpx"
)

// ---- Cómo se pagó --------------------------------------------------------------------------

const mixed = "mixed"

var payWays = []string{"cash", "card", "qr", "transfer"}

// payment es una parte de la cuenta: quince en efectivo y el resto por transferencia.
type payment struct {
	Method string  `json:"method"`
	Amount float64 `json:"amount"`
}

// howPaid es lo que queda en cada pedido. Split solo existe si fue de varias formas.
type howPaid struct {
	Method string
	Split  map[string]float64
}

type payInput struct {
	PaymentMethod string `json:"payment_method"`
	// Con varias formas, cuánto por cada una. Tiene que sumar el total exacto.
	Payments []payment `json:"payments"`
}

// spread reparte lo recibido entre los pedidos, en orden. Todo en centavos.
func (in payInput) spread(totals []float64) ([]howPaid, error) {
	out := make([]howPaid, len(totals))
	if len(in.Payments) == 0 {
		if !slices.Contains(payWays, in.PaymentMethod) {
			return nil, httpx.Invalid("Elige cómo paga: efectivo, tarjeta, QR o transferencia.")
		}
		for i := range out {
			out[i].Method = in.PaymentMethod
		}
		return out, nil
	}
	var due, given int64
	for _, t := range totals {
		due += toCents(t)
	}
	left := map[string]int64{}
	for _, p := range in.Payments {
		if !slices.Contains(payWays, p.Method) || !validMoney(p.Amount) || toCents(p.Amount) == 0 {
			return nil, httpx.Invalid("Revisa cuánto paga con cada forma.")
		}
		left[p.Method] += toCents(p.Amount)
		given += toCents(p.Amount)
	}
	if given != due {
		return nil, httpx.Invalid("Lo que paga con cada forma no suma el total de la cuenta. Revísalo.")
	}
	for i, t := range totals {
		need, split := toCents(t), map[string]float64{}
		for _, way := range payWays {
			if take := min(need, left[way]); take > 0 {
				split[way] = float64(take) / 100
				left[way] -= take
				need -= take
			}
		}
		if len(split) > 1 {
			out[i] = howPaid{mixed, split}
			continue
		}
		// Un pedido que no cuesta nada queda con la primera forma.
		out[i].Method = in.Payments[0].Method
		for way := range split {
			out[i].Method = way
		}
	}
	return out, nil
}

var wayNames = map[string]string{"cash": "efectivo", "card": "tarjeta", "qr": "QR", "transfer": "transferencia"}

func (h howPaid) String() string {
	if h.Method != mixed {
		return wayNames[h.Method]
	}
	var parts []string
	for _, way := range payWays {
		if v, ok := h.Split[way]; ok {
			parts = append(parts, fmt.Sprintf("%s %.2f", wayNames[way], v))
		}
	}
	return strings.Join(parts, " y ")
}

// fixPayment corrige con qué se pagó. El total no cambia, y queda en la bitácora quién lo hizo.
func (a *API) fixPayment(w http.ResponseWriter, r *http.Request) error {
	var in payInput
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out Order, err error) {
		heads, err := lock(ctx, tx, []string{id})
		if err != nil {
			return out, err
		}
		before, err := together(ctx, tx, []string{id})
		if err != nil {
			return out, err
		}
		o := before[0]
		if o.Status != "paid" {
			return out, conflict("order_open", fmt.Sprintf("El pedido %d todavía no está cobrado.", heads[0].Number))
		}
		how, err := in.spread([]float64{o.Total})
		if err != nil {
			return out, err
		}
		was := howPaid{Split: o.PaySplit}
		if o.PaymentMethod != nil {
			was.Method = *o.PaymentMethod
		}
		if was.String() == how[0].String() {
			return o, nil
		}
		// Con la misma llave que cierra la caja: o se corrige antes, o ya no se puede.
		if _, err := tx.Exec(ctx, `SELECT orders.cash_lock($1, false)`, auth.Tenant(r)); err != nil {
			return out, err
		}
		var closed bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders.cash_shifts
			WHERE location_id IS NOT DISTINCT FROM $1::uuid AND closed_at IS NOT NULL AND $2 BETWEEN opened_at AND closed_at)`, o.LocationID, o.PaidAt).Scan(&closed); err != nil {
			return out, err
		}
		if closed {
			return out, conflict("cash_closed", "La caja de ese cobro ya se cerró y se contó. Anota la diferencia en Caja.")
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('app.fix_payment', 'on', true)`); err != nil {
			return out, err
		}
		if _, err := tx.Exec(ctx, `UPDATE orders.orders SET payment_method = $2, pay_split = $3 WHERE order_id = $1`, id, how[0].Method, how[0].Split); err != nil {
			return out, err
		}
		if err := note(ctx, tx, r, id, "payment_fixed", "De "+was.String()+" a "+how[0].String()); err != nil {
			return out, err
		}
		after, err := together(ctx, tx, []string{id})
		if err != nil {
			return out, err
		}
		return after[0], nil
	})
}
