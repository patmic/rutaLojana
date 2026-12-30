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
	Job       string    `json:"job" db:"job"`
	IsActive  bool      `json:"is_active" db:"is_active"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

const staffCols = `user_id::text, email, name, job, is_active, created_at`

func validStaff(name *string, job string) error {
	*name = strings.TrimSpace(*name)
	if *name == "" || len(*name) > 80 {
		return httpx.Invalid("Escribe el nombre de la persona.")
	}
	if !slices.Contains([]string{auth.Dispatch, auth.Floor, auth.Reception, auth.Kitchen}, job) {
		return httpx.Invalid("El puesto debe ser despacho, salón, recepción o cocina.")
	}
	return nil
}

func (a *API) listStaff(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]staffMember, error) {
		return db.List[staffMember](ctx, tx, `SELECT `+staffCols+` FROM tenancy.users
			WHERE tenant_id = $1 AND role = 'tenant_staff' ORDER BY is_active DESC, name`, chi.URLParam(r, "tenant"))
	})
}

func (a *API) createStaff(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Name     string `json:"name"`
		Job      string `json:"job"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := validStaff(&in.Name, in.Job); err != nil {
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
		return db.One[staffMember](ctx, tx, `INSERT INTO tenancy.users (tenant_id, email, password_hash, role, name, job)
			VALUES ($1, $2, $3, 'tenant_staff', $4, $5) RETURNING `+staffCols, chi.URLParam(r, "tenant"), in.Email, hash, in.Name, in.Job)
	})
}

func (a *API) updateStaff(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name     string  `json:"name"`
		Job      string  `json:"job"`
		IsActive bool    `json:"is_active"`
		Password *string `json:"password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := validStaff(&in.Name, in.Job); err != nil {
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
		return db.One[staffMember](ctx, tx, `UPDATE tenancy.users SET name = $3, job = $4, is_active = $5, password_hash = coalesce($6, password_hash)
			WHERE tenant_id = $1 AND user_id = $2 AND role = 'tenant_staff' RETURNING `+staffCols,
			chi.URLParam(r, "tenant"), chi.URLParam(r, "user"), in.Name, in.Job, in.IsActive, hash)
	})
}
