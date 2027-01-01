package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Formas de pedir -------------------------------------------------------------

type Settings struct {
	DineIn      bool `json:"dine_in" db:"dine_in"`
	Pickup      bool `json:"pickup" db:"pickup"`
	PrepMinutes int  `json:"prep_minutes" db:"prep_minutes"`
	// Desde la mesa se puede pedir con solo el nombre, sin crear una cuenta.
	Guests bool `json:"guests" db:"guests"`
}

const settingsCols = `dine_in, pickup, prep_minutes, guests`

func loadSettings(ctx context.Context, tx pgx.Tx) (Settings, error) {
	s, err := db.One[Settings](ctx, tx, `SELECT `+settingsCols+` FROM orders.settings`)
	if errors.Is(err, pgx.ErrNoRows) {
		return Settings{DineIn: true, Pickup: true, PrepMinutes: 20, Guests: true}, nil
	}
	return s, err
}

func respond[T any](a *API, w http.ResponseWriter, r *http.Request, s db.Scope, fn func(ctx context.Context, tx pgx.Tx) (T, error)) error {
	var out T
	err := a.db.Tx(r.Context(), s, func(tx pgx.Tx) (err error) {
		out, err = fn(r.Context(), tx)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) getSettings(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), loadSettings)
}

func (a *API) putSettings(w http.ResponseWriter, r *http.Request) error {
	in := Settings{Guests: true}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !in.DineIn && !in.Pickup {
		return httpx.Invalid("Deja al menos una forma de pedir.")
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (Settings, error) {
		return db.One[Settings](ctx, tx, `INSERT INTO orders.settings (tenant_id, dine_in, pickup, prep_minutes, guests) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (tenant_id) DO UPDATE SET dine_in = excluded.dine_in, pickup = excluded.pickup, prep_minutes = excluded.prep_minutes, guests = excluded.guests
			RETURNING `+settingsCols, auth.Tenant(r), in.DineIn, in.Pickup, in.PrepMinutes, in.Guests)
	})
}

// ---- Resumen del dueño -------------------------------------------------------------

type salesPoint struct {
	Day    string  `json:"day" db:"day"`
	Orders int     `json:"orders" db:"orders"`
	Sales  float64 `json:"sales" db:"sales"`
}

type hourCount struct {
	Weekday int `json:"weekday" db:"weekday"` // 1 = lunes
	Hour    int `json:"hour" db:"hour"`
	Total   int `json:"total" db:"total"`
}

type productSales struct {
	Name     string  `json:"name" db:"name"`
	Quantity int     `json:"quantity" db:"quantity"`
	Sales    float64 `json:"sales" db:"sales"`
}

type totals struct {
	Orders         int      `json:"orders" db:"orders"`
	Paid           int      `json:"paid_orders" db:"paid_orders"`
	Cancelled      int      `json:"cancelled" db:"cancelled"`
	Sales          float64  `json:"sales" db:"sales"`
	AverageTicket  float64  `json:"average_ticket" db:"average_ticket"`
	AverageMinutes *float64 `json:"average_minutes" db:"average_minutes"`
	Customers      int      `json:"customers" db:"customers"`
	Returning      int      `json:"returning_customers" db:"returning_customers"`
}

type summary struct {
	Days int `json:"days"`
	totals
	Series   []salesPoint   `json:"series"`
	Hours    []hourCount    `json:"hours"`
	Products []productSales `json:"products"`
}

// Los días se cuentan en la hora de Ecuador, e incluyen hoy.
const period = `WITH d AS (SELECT (now() AT TIME ZONE 'America/Guayaquil')::date - ($1::int - 1) AS first),
	o AS (SELECT *, created_at AT TIME ZONE 'America/Guayaquil' AS local FROM orders.orders, d
		WHERE created_at >= d.first::timestamp AT TIME ZONE 'America/Guayaquil') `

func (a *API) summary(w http.ResponseWriter, r *http.Request) error {
	days, err := strconv.Atoi(r.URL.Query().Get("days"))
	if err != nil || days < 1 || days > 90 {
		days = 30
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (s summary, err error) {
		s.Days = days
		if s.totals, err = db.One[totals](ctx, tx, period+`SELECT count(*)::int AS orders,
			(count(*) FILTER (WHERE status = 'paid'))::int AS paid_orders, (count(*) FILTER (WHERE status = 'cancelled'))::int AS cancelled,
			coalesce(sum(total) FILTER (WHERE status = 'paid'), 0)::float8 AS sales,
			coalesce(round(avg(total) FILTER (WHERE status = 'paid'), 2), 0)::float8 AS average_ticket,
			round(extract(epoch FROM avg(ready_at - confirmed_at)) / 60)::float8 AS average_minutes,
			(count(DISTINCT customer_id) FILTER (WHERE status = 'paid'))::int AS customers,
			(SELECT count(*)::int FROM (SELECT 1 FROM o WHERE status = 'paid' AND customer_id IS NOT NULL GROUP BY customer_id HAVING count(*) > 1) x) AS returning_customers
			FROM o`, days); err != nil {
			return s, err
		}
		if s.Series, err = db.List[salesPoint](ctx, tx, period+`SELECT day::date::text AS day, count(o.order_id)::int AS orders, coalesce(sum(o.total), 0)::float8 AS sales
			FROM d, generate_series(d.first, d.first + ($1::int - 1), interval '1 day') day
			LEFT JOIN o ON o.local::date = day::date AND o.status = 'paid' GROUP BY day ORDER BY day`, days); err != nil {
			return s, err
		}
		if s.Hours, err = db.List[hourCount](ctx, tx, period+`SELECT extract(isodow FROM local)::int AS weekday, extract(hour FROM local)::int AS hour, count(*)::int AS total
			FROM o WHERE status <> 'cancelled' GROUP BY 1, 2 ORDER BY 1, 2`, days); err != nil {
			return s, err
		}
		s.Products, err = db.List[productSales](ctx, tx, period+`SELECT i.name, sum(i.quantity)::int AS quantity, sum(i.quantity * i.unit_price)::float8 AS sales
			FROM o JOIN orders.order_items i USING (order_id) WHERE o.status = 'paid' GROUP BY i.name ORDER BY quantity DESC, sales DESC LIMIT 10`, days)
		return s, err
	})
}

// ---- El cliente en toda la ruta ------------------------------------------------------

type networkOrder struct {
	TenantID string `json:"tenant_id" db:"tenant_id"`
	// Rated dice si ya calificó a ese negocio.
	Rated bool `json:"rated" db:"rated"`
	Order
}

func (a *API) network(w http.ResponseWriter, r *http.Request) error {
	scope := db.Scope{CustomerID: auth.From(r.Context()).Subject}
	return respond(a, w, r, scope, func(ctx context.Context, tx pgx.Tx) ([]networkOrder, error) {
		return db.List[networkOrder](ctx, tx, `SELECT tenant_id::text, EXISTS (SELECT 1 FROM orders.ratings r
			WHERE r.tenant_id = orders.tenant_id AND r.customer_id = orders.customer_id AND r.product_id IS NULL) AS rated, `+cols+` FROM orders.orders
			ORDER BY status IN ('paid', 'cancelled'), created_at DESC LIMIT 50`)
	})
}

// forgetCustomer borra los datos personales. Un pedido en curso lo impide: el
// negocio lo está preparando y todavía necesita llamar a la persona.
func (a *API) forgetCustomer(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "customer")
	err := a.db.Tx(r.Context(), db.Scope{CustomerID: id}, func(tx pgx.Tx) error {
		var open bool
		if err := tx.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM orders.orders
			WHERE customer_id = $1 AND status IN ('pending', 'confirmed', 'payment'))`, id).Scan(&open); err != nil {
			return err
		}
		if open {
			return httpx.NewError(http.StatusConflict, "order_open", "Tienes un pedido en curso. Cancélalo o espera a que termine para borrar tu cuenta.")
		}
		if _, err := tx.Exec(r.Context(), `DELETE FROM orders.ratings WHERE customer_id = $1`, id); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `SELECT orders.forget_customer($1)`, id)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

type paidOrder struct {
	ID           string    `json:"order_id" db:"order_id"`
	Number       int       `json:"order_number" db:"order_number"`
	CustomerName string    `json:"customer_name" db:"customer_name"`
	Total        float64   `json:"total" db:"total"`
	PaidAt       time.Time `json:"paid_at" db:"paid_at"`
}

// paidByCustomer es la fuente de las estrellas: loyalty-service la consulta.
func (a *API) paidByCustomer(w http.ResponseWriter, r *http.Request) error {
	since, err := time.Parse(time.RFC3339Nano, r.URL.Query().Get("since"))
	if err != nil {
		return httpx.NewError(http.StatusBadRequest, "bad_request", "Falta la fecha since.")
	}
	return respond(a, w, r, db.Scope{TenantID: chi.URLParam(r, "tenant")}, func(ctx context.Context, tx pgx.Tx) ([]paidOrder, error) {
		return db.List[paidOrder](ctx, tx, `SELECT order_id::text, order_number, customer_name, total::float8 AS total, paid_at FROM orders.orders
			WHERE customer_id = $1 AND status = 'paid' AND paid_at >= $2 ORDER BY paid_at LIMIT 200`, chi.URLParam(r, "customer"), since)
	})
}

type tablesInUse struct {
	Tables []string `json:"tables" db:"tables"`
}

// tablesInUse son las mesas donde alguien ya pidió y todavía no se va. Es solo un aviso: un grupo
// comparte mesa y cada persona envía su propio pedido.
func (a *API) tablesInUse(w http.ResponseWriter, r *http.Request) error {
	var out tablesInUse
	var place *string // sin ?location= es el local principal
	if v := r.URL.Query().Get("location"); v != "" {
		place = &v
	}
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[tablesInUse](r.Context(), tx, `SELECT coalesce(array_agg(DISTINCT table_label), '{}') AS tables
			FROM orders.orders WHERE table_label IS NOT NULL AND (status IN ('pending', 'confirmed', 'payment') OR `+stillSeated+`)
			AND location_id IS NOT DISTINCT FROM $1::uuid AND reservation_id IS NULL
			AND created_at > now() - interval '4 hours'`, place)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}
