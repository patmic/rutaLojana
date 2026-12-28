package api

import (
	"context"
	"net/http"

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

func listOwn(ctx context.Context, tx pgx.Tx, customer string) ([]ownRating, error) {
	return db.List[ownRating](ctx, tx, `SELECT product_id::text, stars::int AS stars FROM orders.ratings WHERE customer_id = $1`, customer)
}

func (a *API) rate(w http.ResponseWriter, r *http.Request) error {
	var in ownRating
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Stars < 1 || in.Stars > 5 {
		return httpx.Invalid("Elige de 1 a 5 estrellas.")
	}
	customer := auth.From(r.Context()).Subject
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]ownRating, error) {
		tag, err := tx.Exec(ctx, `INSERT INTO orders.ratings (tenant_id, customer_id, product_id, stars)
			SELECT $1, $2::uuid, $3::uuid, $4
			WHERE EXISTS (SELECT 1 FROM orders.orders o WHERE o.customer_id = $2::uuid AND o.status = 'paid' AND ($3::uuid IS NULL
				OR EXISTS (SELECT 1 FROM orders.order_items i WHERE i.order_id = o.order_id AND i.product_id = $3::uuid)))
			ON CONFLICT ON CONSTRAINT ratings_one_vote DO UPDATE SET stars = excluded.stars`,
			auth.Tenant(r), customer, in.ProductID, in.Stars)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			return nil, httpx.NewError(http.StatusConflict, "not_ordered", "Podrás calificar cuando hayas pagado un pedido.")
		}
		return listOwn(ctx, tx, customer)
	})
}
