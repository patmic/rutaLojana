package api

import (
	"context"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Calificaciones --------------------------------------------------------------
//
// Hacia afuera solo salen promedios: ni el negocio ni otros clientes ven quién votó.

type siteRating struct {
	TenantID string  `json:"tenant_id" db:"tenant_id"`
	Average  float64 `json:"average" db:"average"`
	Count    int     `json:"count" db:"count"`
}

type rating struct {
	// ProductID es nil en la calificación del negocio.
	ProductID *string `json:"product_id" db:"product_id"`
	Average   float64 `json:"average" db:"average"`
	Count     int     `json:"count" db:"count"`
}

type ownRating struct {
	ProductID *string `json:"product_id" db:"product_id"`
	Stars     int     `json:"stars" db:"stars"`
	// Solo en la calificación del negocio. Lo lee el negocio, sin saber de quién es.
	Comment *string `json:"comment" db:"comment"`
	// El trato del personal en un pedido. Va sin producto.
	OrderID *string `json:"order_id" db:"order_id"`
}

const averages = `round(avg(stars), 1)::float8 AS average, count(*)::int AS count FROM orders.ratings`

func (a *API) publicRatings(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Cache-Control", "public, max-age=30")
	return respond(a, w, r, db.Scope{Superadmin: true}, func(ctx context.Context, tx pgx.Tx) ([]siteRating, error) {
		return db.List[siteRating](ctx, tx, `SELECT tenant_id::text, `+averages+` WHERE product_id IS NULL GROUP BY tenant_id`)
	})
}

func (a *API) ratings(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]rating, error) {
		return db.List[rating](ctx, tx, `SELECT product_id::text, `+averages+` GROUP BY product_id`)
	})
}

func (a *API) myRatings(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]ownRating, error) {
		return listOwn(ctx, tx, auth.From(r.Context()).Subject)
	})
}

type networkRating struct {
	TenantID string `json:"tenant_id" db:"tenant_id"`
	Stars    int    `json:"stars" db:"stars"`
}

// networkRatings son los negocios que ya calificó el cliente, en toda la ruta.
func (a *API) networkRatings(w http.ResponseWriter, r *http.Request) error {
	scope := db.Scope{CustomerID: auth.From(r.Context()).Subject}
	return respond(a, w, r, scope, func(ctx context.Context, tx pgx.Tx) ([]networkRating, error) {
		return db.List[networkRating](ctx, tx, `SELECT tenant_id::text, stars::int AS stars FROM orders.ratings WHERE product_id IS NULL`)
	})
}

func listOwn(ctx context.Context, tx pgx.Tx, customer string) ([]ownRating, error) {
	return db.List[ownRating](ctx, tx, `SELECT product_id::text, stars::int AS stars, comment, NULL::text AS order_id FROM orders.ratings WHERE customer_id = $1
		UNION ALL SELECT NULL, service_stars::int, NULL, order_id::text FROM orders.orders WHERE customer_id = $1 AND service_stars IS NOT NULL`, customer)
}

// fulfilled dice si la persona ya fue: la reserva está terminada, o llegó y su turno
// pasó aunque el negocio no haya marcado que se fue.
func (m reservation) fulfilled(now time.Time) bool {
	return m.Status == "completed" || (m.Status == "seated" && !m.EndsAt.IsZero() && m.EndsAt.Before(now))
}

// visited pregunta a reservas si el cliente cumplió alguna en este negocio.
func (a *API) visited(r *http.Request) (bool, error) {
	var mine []reservation
	if err := a.ask(r, a.reservationsURL+"/api/reservations/mine", &mine); err != nil {
		return false, err
	}
	now := time.Now()
	for _, m := range mine {
		if m.fulfilled(now) {
			return true, nil
		}
	}
	return false, nil
}

// rate guarda el voto. Al negocio lo califica quien pagó un pedido o cumplió una
// reserva; un plato, solo quien lo pidió y lo pagó.
func (a *API) rate(w http.ResponseWriter, r *http.Request) error {
	var in ownRating
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Stars < 1 || in.Stars > 5 {
		return httpx.Invalid("Elige de 1 a 5 estrellas.")
	}
	if in.Comment != nil {
		text := strings.TrimSpace(*in.Comment)
		if in.Comment = &text; utf8.RuneCountInString(text) > 500 || in.ProductID != nil {
			return httpx.Invalid("El comentario es para el negocio y admite hasta 500 caracteres.")
		}
	}
	customer := auth.From(r.Context()).Subject
	if in.OrderID != nil {
		if in.ProductID != nil || in.Comment != nil {
			return httpx.Invalid("El trato se califica solo con estrellas.")
		}
		return a.rateService(w, r, customer, *in.OrderID, in.Stars)
	}
	visited, noAnswer := false, error(nil)
	if in.ProductID == nil {
		visited, noAnswer = a.visited(r)
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]ownRating, error) {
		tag, err := tx.Exec(ctx, `INSERT INTO orders.ratings (tenant_id, customer_id, product_id, stars, comment)
			SELECT $1, $2::uuid, $3::uuid, $4, coalesce($6, '')
			WHERE $5 OR EXISTS (SELECT 1 FROM orders.orders o WHERE o.customer_id = $2::uuid AND o.status = 'paid' AND ($3::uuid IS NULL
				OR EXISTS (SELECT 1 FROM orders.order_items i WHERE i.order_id = o.order_id AND i.product_id = $3::uuid)))
			ON CONFLICT ON CONSTRAINT ratings_one_vote DO UPDATE SET stars = excluded.stars,
				comment = coalesce($6, ratings.comment)`,
			auth.Tenant(r), customer, in.ProductID, in.Stars, visited, in.Comment)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			// Sin respuesta de reservas no se puede decir que no fue. Quien pagó un pedido no la necesita.
			if noAnswer != nil {
				return nil, noAnswer
			}
			return nil, httpx.NewError(http.StatusConflict, "not_ordered", "Podrás calificar cuando hayas pagado un pedido o cumplido una reserva.")
		}
		return listOwn(ctx, tx, customer)
	})
}

// rateService guarda qué tal fue el trato en un pedido pagado. El pedido ya sabe quién atendió.
func (a *API) rateService(w http.ResponseWriter, r *http.Request, customer, order string, stars int) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]ownRating, error) {
		tag, err := tx.Exec(ctx, `UPDATE orders.orders SET service_stars = $3 WHERE order_id = $1 AND customer_id = $2 AND status = 'paid'`, order, customer, stars)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, httpx.NewError(http.StatusConflict, "not_ordered", "Podrás calificar cuando hayas pagado el pedido.")
		}
		return listOwn(ctx, tx, customer)
	})
}
