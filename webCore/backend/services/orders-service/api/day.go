package api

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Cómo estuvo el día --------------------------------------------------------------------

type cancelledOrder struct {
	Number       int       `json:"order_number" db:"order_number"`
	CustomerName string    `json:"customer_name" db:"customer_name"`
	Total        float64   `json:"total" db:"total"`
	Reason       string    `json:"reason" db:"reason"`
	Actor        *string   `json:"actor" db:"actor"`
	At           time.Time `json:"at" db:"at"`
}

type teamSales struct {
	Actor  string  `json:"actor" db:"actor"`
	Orders int     `json:"orders" db:"orders"`
	Sales  float64 `json:"sales" db:"sales"`
}

type service struct {
	Discounts      float64  `json:"discounts" db:"discounts"`
	AverageMinutes *float64 `json:"average_minutes" db:"average_minutes"`
	Prepared       int      `json:"prepared" db:"prepared"`
	Late           int      `json:"late" db:"late"`
	Unpaid         float64  `json:"unpaid" db:"unpaid"`
	UnpaidOrders   int      `json:"unpaid_orders" db:"unpaid_orders"`
	// El mismo día de la semana pasada, hasta esta misma hora si es hoy.
	LastWeek float64 `json:"last_week" db:"last_week"`
}

type dayReport struct {
	Day string `json:"day"`
	takings
	service
	Cancelled []cancelledOrder `json:"cancelled"`
	Team      []teamSales      `json:"team"`
	Products  []productSales   `json:"products"`
}

// Un día va de medianoche a medianoche en Ecuador. Se cuenta por la hora del cobro.
const dayRange = `WITH d AS (SELECT $1::text::timestamp AT TIME ZONE 'America/Guayaquil' AS a,
	($1::text::timestamp + interval '1 day') AT TIME ZONE 'America/Guayaquil' AS b) `

// day resume un día para quien no estuvo: cuánto entró y cómo, qué se canceló y por qué,
// cuánto tardó la cocina y quién cobró.
func (a *API) day(w http.ResponseWriter, r *http.Request) error {
	when, err := time.Parse(time.DateOnly, r.URL.Query().Get("day"))
	if err != nil {
		return httpx.NewError(http.StatusBadRequest, "bad_request", "El día debe tener el formato AAAA-MM-DD.")
	}
	day := when.Format(time.DateOnly)
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out dayReport, err error) {
		out.Day = day
		if out.takings, err = db.One[takings](ctx, tx, dayRange+`SELECT `+takingsCols+` FROM orders.orders, d
			WHERE status = 'paid' AND paid_at >= d.a AND paid_at < d.b`, day); err != nil {
			return out, err
		}
		if out.service, err = db.One[service](ctx, tx, dayRange+`SELECT
			coalesce(sum(o.discount) FILTER (WHERE o.status = 'paid' AND o.paid_at >= d.a AND o.paid_at < d.b), 0)::float8 AS discounts,
			round(extract(epoch FROM avg(o.ready_at - greatest(o.confirmed_at, o.scheduled_for - interval '1 hour'))
				FILTER (WHERE o.ready_at >= d.a AND o.ready_at < d.b)) / 60)::float8 AS average_minutes,
			(count(*) FILTER (WHERE o.ready_at >= d.a AND o.ready_at < d.b))::int AS prepared,
			(count(*) FILTER (WHERE o.ready_at >= d.a AND o.ready_at < d.b AND o.ready_at > o.ready_by))::int AS late,
			coalesce(sum(o.total) FILTER (WHERE o.status IN ('confirmed', 'payment') AND o.created_at >= d.a AND o.created_at < d.b), 0)::float8 AS unpaid,
			(count(*) FILTER (WHERE o.status IN ('confirmed', 'payment') AND o.created_at >= d.a AND o.created_at < d.b))::int AS unpaid_orders,
			coalesce(sum(o.total) FILTER (WHERE o.status = 'paid' AND o.paid_at >= d.a - interval '7 days'
				AND o.paid_at < least(d.b, now()) - interval '7 days'), 0)::float8 AS last_week
			FROM d LEFT JOIN orders.orders o ON o.created_at >= d.a - interval '14 days'`, day); err != nil {
			return out, err
		}
		if out.Cancelled, err = db.List[cancelledOrder](ctx, tx, dayRange+`SELECT o.order_number, o.customer_name, o.total::float8 AS total,
			o.cancel_reason AS reason, l.actor, l.logged_at AS at
			FROM d JOIN orders.order_log l ON l.step = 'cancelled' AND l.logged_at >= d.a AND l.logged_at < d.b
			JOIN orders.orders o USING (order_id) ORDER BY l.log_id DESC LIMIT 50`, day); err != nil {
			return out, err
		}
		if out.Team, err = db.List[teamSales](ctx, tx, dayRange+`SELECT coalesce(l.actor, 'Sin nombre') AS actor, count(*)::int AS orders, sum(o.total)::float8 AS sales
			FROM d JOIN orders.orders o ON o.status = 'paid' AND o.paid_at >= d.a AND o.paid_at < d.b
			LEFT JOIN orders.order_log l ON l.order_id = o.order_id AND l.step = 'paid' GROUP BY 1 ORDER BY sales DESC LIMIT 20`, day); err != nil {
			return out, err
		}
		out.Products, err = db.List[productSales](ctx, tx, dayRange+`SELECT i.name, sum(i.quantity)::int AS quantity, sum(i.quantity * i.unit_price)::float8 AS sales
			FROM d JOIN orders.orders o ON o.status = 'paid' AND o.paid_at >= d.a AND o.paid_at < d.b
			JOIN orders.order_items i USING (order_id) GROUP BY i.name ORDER BY quantity DESC, sales DESC LIMIT 5`, day)
		return out, err
	})
}

// ---- Opiniones --------------------------------------------------------------------------------

type review struct {
	Stars   int       `json:"stars" db:"stars"`
	Comment string    `json:"comment" db:"comment"`
	At      time.Time `json:"at" db:"at"`
}

type reviews struct {
	Average float64 `json:"average" db:"average"`
	Count   int     `json:"count" db:"count"`
	// Cuántos votos de 1, 2, 3, 4 y 5 estrellas.
	Stars []int `json:"stars" db:"stars"`
	// Con comentario, de la más nueva a la más antigua.
	Comments []review  `json:"comments" db:"-"`
	Service  treatment `json:"service" db:"-"`
}

// treatment es el trato del personal.
type treatment struct {
	Average float64  `json:"average" db:"average"`
	Count   int      `json:"count" db:"count"`
	People  []person `json:"people" db:"-"`
}

type person struct {
	Name string `json:"name" db:"name"`
	// served, cooked o dispatched.
	Part string `json:"part" db:"part"`
	// null mientras tenga menos de minVotes: con uno o dos se sabría quién votó.
	Average *float64 `json:"average" db:"average"`
	Count   int      `json:"count" db:"count"`
}

const minVotes = 3

// reviews es lo que la gerencia lee de sus clientes. Nunca dice quién lo escribió.
func (a *API) reviews(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, db.Scope{TenantID: auth.Tenant(r)}, func(ctx context.Context, tx pgx.Tx) (out reviews, err error) {
		if out, err = db.One[reviews](ctx, tx, `SELECT coalesce(round(avg(stars), 1), 0)::float8 AS average, count(*)::int AS count,
			ARRAY[count(*) FILTER (WHERE stars = 1), count(*) FILTER (WHERE stars = 2), count(*) FILTER (WHERE stars = 3),
				count(*) FILTER (WHERE stars = 4), count(*) FILTER (WHERE stars = 5)]::int[] AS stars
			FROM orders.ratings WHERE product_id IS NULL`); err != nil {
			return out, err
		}
		out.Comments, err = db.List[review](ctx, tx, `SELECT stars::int AS stars, comment, updated_at AS at FROM orders.ratings
			WHERE product_id IS NULL AND comment <> '' ORDER BY updated_at DESC LIMIT 100`)
		if err != nil {
			return out, err
		}
		if out.Service, err = db.One[treatment](ctx, tx, `SELECT coalesce(round(avg(service_stars), 1), 0)::float8 AS average, count(*)::int AS count
			FROM orders.orders WHERE service_stars IS NOT NULL`); err != nil {
			return out, err
		}
		out.Service.People, err = db.List[person](ctx, tx, `SELECT name, part, CASE WHEN count(*) >= $1 THEN round(avg(service_stars), 1)::float8 END AS average,
			count(*)::int AS count
			FROM orders.orders, LATERAL (VALUES (served_by, 'served'), (cooked_by, 'cooked'), (dispatched_by, 'dispatched')) AS who (name, part)
			WHERE service_stars IS NOT NULL AND name <> '' GROUP BY name, part ORDER BY part DESC, average DESC NULLS LAST, name LIMIT 100`, minVotes)
		return out, err
	})
}
