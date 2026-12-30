package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"

	"localidad/backend/shared/httpx"
)

// ---- Agotados ----------------------------------------------------------------------------
//
// La cocina es la primera en saber que algo se acabó. Cualquiera del equipo lo apaga desde
// su pantalla; el precio, la foto y lo demás siguen siendo de la gerencia.

type stockItem struct {
	ID          string   `json:"product_id" db:"product_id"`
	Name        string   `json:"name" db:"name"`
	Category    string   `json:"category" db:"category"`
	IsAvailable bool     `json:"is_available" db:"is_available"`
	AbsentAt    []string `json:"absent_at" db:"absent_at"`
}

const stockSQL = `SELECT p.product_id::text, p.name, c.name AS category, p.is_available, p.absent_at
	FROM catalog.products p JOIN catalog.categories c USING (category_id) `

func (a *API) stock(w http.ResponseWriter, r *http.Request) error {
	return list[stockItem](a, w, r, stockSQL+`WHERE c.is_active ORDER BY c.position, c.name, p.position, p.name`)
}

func (a *API) setStock(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Available bool `json:"available"`
		// Solo en ese local: su identificador o "principal". Sin valor, en todo el negocio.
		Place *string `json:"place"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Place != nil && (*in.Place == "" || len(*in.Place) > 40) {
		return httpx.Invalid("El local no es válido.")
	}
	return one[stockItem](a, w, r, http.StatusOK, `WITH p AS (UPDATE catalog.products SET
			is_available = CASE WHEN $3::text IS NULL OR $2 THEN $2 ELSE is_available END,
			absent_at = CASE WHEN $3::text IS NULL THEN absent_at
				WHEN $2 THEN array_remove(absent_at, $3) ELSE array_append(array_remove(absent_at, $3), $3) END
			WHERE product_id = $1 RETURNING *)
		SELECT p.product_id::text, p.name, c.name AS category, p.is_available, p.absent_at
			FROM p JOIN catalog.categories c USING (category_id)`, chi.URLParam(r, "id"), in.Available, in.Place)
}
