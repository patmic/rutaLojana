package api

import (
	"context"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/db"
	"localidad/backend/shared/hours"
	"localidad/backend/shared/httpx"
)

// location es otro local del mismo negocio. El principal va en el negocio.
type location struct {
	ID           string     `json:"location_id" db:"location_id"`
	Name         string     `json:"name" db:"name"`
	Address      string     `json:"address" db:"address"`
	Phone        *string    `json:"phone" db:"phone"`
	Latitude     *float64   `json:"latitude" db:"latitude"`
	Longitude    *float64   `json:"longitude" db:"longitude"`
	OpeningHours hours.Week `json:"opening_hours" db:"opening_hours"`
}

const locationCols = `location_id::text, name, address, phone, latitude, longitude, opening_hours`

const locationsJSON = `(SELECT coalesce(jsonb_agg(to_jsonb(l) - 'tenant_id' ORDER BY l.position, l.name), '[]')
	FROM tenancy.locations l WHERE l.tenant_id = t.tenant_id) AS locations`

type locationInput struct {
	Name         string     `json:"name"`
	Address      string     `json:"address"`
	Phone        *string    `json:"phone"`
	Latitude     *float64   `json:"latitude"`
	Longitude    *float64   `json:"longitude"`
	OpeningHours hours.Week `json:"opening_hours"`
	Position     int        `json:"position"`
}

func (in *locationInput) decode(r *http.Request) error {
	if err := httpx.Decode(r, in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 80 || len(in.Address) > 200 {
		return httpx.Invalid("El local necesita un nombre de hasta 80 caracteres.")
	}
	if in.Phone != nil && *in.Phone == "" {
		in.Phone = nil
	}
	if in.Phone != nil && !phoneRe.MatchString(*in.Phone) {
		return httpx.Invalid("El celular debe incluir el código de país, por ejemplo +593991234567.")
	}
	return nil
}

func (a *API) setHours(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OpeningHours hours.Week `json:"opening_hours"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.change(w, r, `UPDATE tenancy.tenants SET opening_hours = $2 WHERE tenant_id = $1`, in.OpeningHours)
}

func (a *API) listLocations(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]location, error) {
		return db.List[location](ctx, tx, `SELECT `+locationCols+` FROM tenancy.locations WHERE tenant_id = $1 ORDER BY position, name`, chi.URLParam(r, "tenant"))
	})
}

func (a *API) createLocation(w http.ResponseWriter, r *http.Request) error {
	var in locationInput
	if err := in.decode(r); err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (location, error) {
		return db.One[location](ctx, tx, `INSERT INTO tenancy.locations (tenant_id, name, address, phone, latitude, longitude, opening_hours, position)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING `+locationCols,
			chi.URLParam(r, "tenant"), in.Name, in.Address, in.Phone, in.Latitude, in.Longitude, in.OpeningHours, in.Position)
	})
}

func (a *API) updateLocation(w http.ResponseWriter, r *http.Request) error {
	var in locationInput
	if err := in.decode(r); err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (location, error) {
		return db.One[location](ctx, tx, `UPDATE tenancy.locations SET name = $3, address = $4, phone = $5, latitude = $6, longitude = $7,
			opening_hours = $8, position = $9 WHERE tenant_id = $1 AND location_id = $2 RETURNING `+locationCols,
			chi.URLParam(r, "tenant"), chi.URLParam(r, "id"), in.Name, in.Address, in.Phone, in.Latitude, in.Longitude, in.OpeningHours, in.Position)
	})
}

func (a *API) deleteLocation(w http.ResponseWriter, r *http.Request) error {
	return a.remove(w, r, `DELETE FROM tenancy.locations WHERE tenant_id = $1 AND location_id = $2`, chi.URLParam(r, "tenant"), chi.URLParam(r, "id"))
}

// remove borra una fila y responde 204, o 404 si no existía.
func (a *API) remove(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	err := a.db.Tx(r.Context(), scope(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), sql, args...)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}
