package api

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/httpx"
)

// ---- Agotados ----------------------------------------------------------------------------
//
// La cocina es la primera en saber que algo se acabó. Cualquiera del equipo lo apaga desde
// su pantalla; el precio, la foto y lo demás siguen siendo de la gerencia.

type stockItem struct {
	ID          string     `json:"product_id" db:"product_id"`
	Name        string     `json:"name" db:"name"`
	Category    string     `json:"category" db:"category"`
	IsAvailable bool       `json:"is_available" db:"is_available"`
	LocationID  *string    `json:"location_id" db:"location_id"`
	SoldOutAt   *time.Time `json:"sold_out_at" db:"sold_out_at"`
	// Ya pasaron seis horas: hay que preguntar si volvió a haber.
	Ask bool `json:"ask" db:"ask"`
}

const stockCols = `p.product_id::text, p.name, c.name AS category, p.is_available, p.location_id::text, p.sold_out_at,
	coalesce(p.ask_again_at <= now(), false) AS ask`

// stock devuelve lo de un local, o lo de todos los que ve quien pregunta con ?location=all.
func (a *API) stock(w http.ResponseWriter, r *http.Request) error {
	return list[stockItem](a, w, r, `SELECT `+stockCols+` FROM catalog.products p JOIN catalog.categories c USING (category_id)
		WHERE c.is_active AND ($2 OR p.location_id IS NOT DISTINCT FROM $1::uuid)
		ORDER BY c.position, c.name, p.position, p.name`, placeOrAll(r), everywhere(r))
}

func everywhere(r *http.Request) bool { return r.URL.Query().Get("location") == "all" }

func placeOrAll(r *http.Request) *string {
	if everywhere(r) {
		return nil
	}
	return place(r)
}

func (a *API) setStock(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Available bool `json:"available"`
		// Si sigue agotado: preguntar otra vez en seis horas ("later") o nunca ("never").
		Ask string `json:"ask"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Ask != "" && in.Ask != "later" && in.Ask != "never" {
		return httpx.Invalid("Elige preguntar más tarde o no volver a preguntar.")
	}
	return one[stockItem](a, w, r, http.StatusOK, `WITH p AS (UPDATE catalog.products SET is_available = $2,
			ask_again_at = CASE $3 WHEN 'later' THEN now() + interval '6 hours' WHEN 'never' THEN NULL ELSE ask_again_at END
			WHERE product_id = $1 RETURNING *)
		SELECT `+stockCols+` FROM p JOIN catalog.categories c USING (category_id)`, chi.URLParam(r, "id"), in.Available, in.Ask)
}

// ---- Copiar el menú de otro local ------------------------------------------------------------

type copied struct {
	Categories int `json:"categories"`
	Products   int `json:"products"`
}

// copyMenu copia un menú entero de un local a otro. Después cada uno sigue por su cuenta.
// Con replace, el de destino se borra antes; sin él, solo se agrega lo que falta.
func (a *API) copyMenu(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		From    *string `json:"from"` // null es el principal
		To      *string `json:"to"`
		Replace bool    `json:"replace"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var out copied
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		return copyBetween(r.Context(), tx, auth.Tenant(r), in.From, in.To, in.Replace, &out)
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func copyBetween(ctx context.Context, tx pgx.Tx, tenant string, from, to *string, replace bool, out *copied) error {
	// Dos copias a la vez se esperan: la segunda parte de lo que dejó la primera.
	if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('menu:' || $1, 0))`, tenant); err != nil {
		return err
	}
	// Los compara la base: un mismo identificador se puede escribir de varias formas, y
	// reemplazar un menú por sí mismo sería borrarlo.
	var same, any bool
	if err := tx.QueryRow(ctx, `SELECT $1::uuid IS NOT DISTINCT FROM $2::uuid,
		EXISTS (SELECT 1 FROM catalog.categories WHERE location_id IS NOT DISTINCT FROM $1::uuid)`, from, to).Scan(&same, &any); err != nil {
		return err
	}
	if same {
		return httpx.Invalid("Elige dos locales distintos.")
	}
	// Reemplazar por un menú vacío sería borrarlo sin querer.
	if !any {
		return httpx.NewError(http.StatusConflict, "empty_menu", "Ese local todavía no tiene menú para copiar.")
	}
	if replace {
		for _, table := range []string{"products", "categories"} {
			if _, err := tx.Exec(ctx, `DELETE FROM catalog.`+table+` WHERE location_id IS NOT DISTINCT FROM $1::uuid`, to); err != nil {
				return err
			}
		}
	}
	tag, err := tx.Exec(ctx, `INSERT INTO catalog.categories (tenant_id, name, description, position, is_active, location_id)
		SELECT $1, name, description, position, is_active, $3::uuid FROM catalog.categories WHERE location_id IS NOT DISTINCT FROM $2::uuid
		ON CONFLICT DO NOTHING`, tenant, from, to)
	if err != nil {
		return err
	}
	out.Categories = int(tag.RowsAffected())
	tag, err = tx.Exec(ctx, `INSERT INTO catalog.products (tenant_id, category_id, name, description, price, currency, image_url, tags, attributes,
			position, is_available, options, ingredients, model_url, image_credit)
		SELECT $1, there.category_id, p.name, p.description, p.price, p.currency, p.image_url, p.tags, p.attributes,
			p.position, true, p.options, p.ingredients, p.model_url, p.image_credit
		FROM catalog.products p JOIN catalog.categories here USING (category_id)
		JOIN catalog.categories there ON there.name = here.name AND there.location_id IS NOT DISTINCT FROM $3::uuid
		WHERE p.location_id IS NOT DISTINCT FROM $2::uuid ON CONFLICT DO NOTHING`, tenant, from, to)
	out.Products = int(tag.RowsAffected())
	return err
}
