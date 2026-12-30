package api

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// staffMember atiende el negocio desde despacho, salón, recepción o cocina. Lo administra el
// dueño, sin pasar por el superAdmin.
type staffMember struct {
	UserID    string    `json:"user_id" db:"user_id"`
	Email     string    `json:"email" db:"email"`
	Name      string    `json:"name" db:"name"`
	Job       string    `json:"job" db:"job"` // el principal
	OtherJobs []string  `json:"other_jobs" db:"other_jobs"`
	IsActive  bool      `json:"is_active" db:"is_active"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
	// Dónde trabaja: identificadores de local o "principal". Vacío, en todos.
	Places []string `json:"places" db:"places"`
}

const staffCols = `user_id::text, email, name, job, other_jobs, is_active, created_at, places`

func validStaff(name *string, job string, others *[]string) error {
	*name = strings.TrimSpace(*name)
	if *name == "" || len(*name) > 80 {
		return httpx.Invalid("Escribe el nombre de la persona.")
	}
	for _, j := range append([]string{job}, *others...) {
		if !slices.Contains([]string{auth.Dispatch, auth.Floor, auth.Reception, auth.Kitchen}, j) {
			return httpx.Invalid("El puesto debe ser despacho, salón, recepción o cocina.")
		}
	}
	// Sin repetidos ni el principal, que ya cuenta.
	clean := []string{}
	for _, j := range *others {
		if j != job && !slices.Contains(clean, j) {
			clean = append(clean, j)
		}
	}
	*others = clean
	return nil
}

// validPlaces comprueba que cada local sea del negocio y quita los repetidos.
func validPlaces(ctx context.Context, tx pgx.Tx, tenant string, places []string) ([]string, error) {
	slices.Sort(places)
	places = slices.Compact(places)
	if places == nil {
		places = []string{}
	}
	var known int
	if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM unnest($2::text[]) p
		WHERE p = 'principal' OR EXISTS (SELECT 1 FROM tenancy.locations l WHERE l.tenant_id = $1 AND l.location_id::text = p)`, tenant, places).Scan(&known); err != nil {
		return nil, err
	}
	if known != len(places) {
		return nil, httpx.Invalid("Uno de los locales ya no existe. Actualiza la pantalla.")
	}
	return places, nil
}

func (a *API) listStaff(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]staffMember, error) {
		return db.List[staffMember](ctx, tx, `SELECT `+staffCols+` FROM tenancy.users
			WHERE tenant_id = $1 AND role = 'tenant_staff' ORDER BY is_active DESC, name`, chi.URLParam(r, "tenant"))
	})
}

func (a *API) createStaff(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string   `json:"email"`
		Password string   `json:"password"`
		Name     string   `json:"name"`
		Job      string   `json:"job"`
		Others   []string `json:"other_jobs"`
		Places   []string `json:"places"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := validStaff(&in.Name, in.Job, &in.Others); err != nil {
		return err
	}
	if !validEmail(in.Email) {
		return httpx.Invalid("El correo no es válido.")
	}
	hash, err := hashPassword(in.Password)
	if err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (staffMember, error) {
		places, err := validPlaces(ctx, tx, chi.URLParam(r, "tenant"), in.Places)
		if err != nil {
			return staffMember{}, err
		}
		return db.One[staffMember](ctx, tx, `INSERT INTO tenancy.users (tenant_id, email, password_hash, role, name, job, places, other_jobs)
			VALUES ($1, $2, $3, 'tenant_staff', $4, $5, $6, $7) RETURNING `+staffCols, chi.URLParam(r, "tenant"), in.Email, hash, in.Name, in.Job, places, in.Others)
	})
}

func (a *API) updateStaff(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name     string  `json:"name"`
		Job      string  `json:"job"`
		IsActive bool    `json:"is_active"`
		Password *string `json:"password"`
		// Sin valor, se dejan como estaban.
		Places *[]string `json:"places"`
		Others *[]string `json:"other_jobs"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	others := []string{}
	if in.Others != nil {
		others = *in.Others
	}
	if err := validStaff(&in.Name, in.Job, &others); err != nil {
		return err
	}
	var hash *string
	if in.Password != nil && *in.Password != "" {
		h, err := hashPassword(*in.Password)
		if err != nil {
			return err
		}
		hash = &h
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (staffMember, error) {
		var places []string
		if in.Places != nil {
			var err error
			if places, err = validPlaces(ctx, tx, chi.URLParam(r, "tenant"), *in.Places); err != nil {
				return staffMember{}, err
			}
		}
		return db.One[staffMember](ctx, tx, `UPDATE tenancy.users SET name = $3, job = $4, is_active = $5, password_hash = coalesce($6, password_hash),
			places = coalesce($7, places),
			-- El que pasa a principal deja de estar entre los demás.
			other_jobs = CASE WHEN $8 THEN $9::text[] ELSE array_remove(other_jobs, $4) END,
			-- Con otra contraseña, o sin acceso, las sesiones abiertas no vuelven aunque lo reactiven.
			sessions_since = CASE WHEN $6 IS NULL AND ($5 OR NOT is_active) THEN sessions_since ELSE date_trunc('second', now()) END
			WHERE tenant_id = $1 AND user_id = $2 AND role = 'tenant_staff' RETURNING `+staffCols,
			chi.URLParam(r, "tenant"), chi.URLParam(r, "user"), in.Name, in.Job, in.IsActive, hash, places, in.Others != nil, others)
	})
}
