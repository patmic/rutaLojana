package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

var demoTenants = []string{"tamal-lojano", "el-fogon"}

func demoAdmin(tenantID string) string { return "admin@" + tenantID + ".test" }

// demoStaff es una cuenta por puesto, para ver el panel como lo ve cada persona del equipo.
var demoStaff = []struct {
	key, job, name string
	others         []string
}{
	{auth.Floor, auth.Floor, "Mesero de prueba", nil},
	{auth.Kitchen, auth.Kitchen, "Cocina de prueba", nil},
	{auth.Reception, auth.Reception, "Recepción de prueba", nil},
	{auth.Dispatch, auth.Dispatch, "Despacho", nil},
	{"varios", auth.Floor, "Varios puestos de prueba", []string{auth.Reception, auth.Dispatch}},
}

func demoAccount(key, tenantID string) string { return key + "@" + tenantID + ".test" }

// demoAccounts devuelve las cuentas que entran sin contraseña. Hacen falta las
// tres condiciones: así, copiar DEMO_QUICK_LOGIN a producción no abre nada.
func demoAccounts() []string {
	if config.String("DEMO_QUICK_LOGIN", "false") != "true" ||
		config.String("SEED_DEMO_DATA", "false") != "true" ||
		config.String("ENVIRONMENT", "production") != "development" {
		return nil
	}
	out := []string{strings.ToLower(config.String("SUPERADMIN_EMAIL", ""))}
	for _, id := range demoTenants {
		for _, s := range demoStaff {
			out = append(out, demoAccount(s.key, id))
		}
		out = append(out, demoAdmin(id))
	}
	return out
}

type demoProfile struct {
	Email string `json:"email" db:"email"`
	Role  string `json:"role" db:"role"`
	Job   string `json:"job" db:"job"` // vacío si no es del equipo
	// Los demás puestos que cubre.
	OtherJobs []string `json:"other_jobs" db:"other_jobs"`
	Business  string   `json:"business" db:"business"`
}

func (a *API) demoProfiles(w http.ResponseWriter, r *http.Request) error {
	accounts := demoAccounts()
	if accounts == nil {
		httpx.JSON(w, http.StatusOK, []demoProfile{})
		return nil
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]demoProfile, error) {
		return db.List[demoProfile](ctx, tx, `SELECT u.email, u.role, coalesce(u.job, '') AS job, u.other_jobs, coalesce(t.display_name, '') AS business
			FROM tenancy.users u LEFT JOIN tenancy.tenants t USING (tenant_id)
			WHERE lower(u.email) = ANY($1) AND u.is_active
			ORDER BY array_position($1::text[], lower(u.email))`, accounts)
	})
}

func (a *API) demoLogin(w http.ResponseWriter, r *http.Request) error {
	accounts := demoAccounts()
	if accounts == nil {
		return httpx.NewError(http.StatusNotFound, "not_found", "El acceso rápido está apagado.")
	}
	var in struct {
		Email string `json:"email"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		u, err := db.One[account](ctx, tx, `SELECT `+userCols+` FROM tenancy.users
			WHERE lower(email) = lower($1) AND is_active AND lower(email) = ANY($2)`, in.Email, accounts)
		if errors.Is(err, pgx.ErrNoRows) {
			return tokenResponse{}, httpx.NewError(http.StatusForbidden, "forbidden", "Esta cuenta no tiene acceso rápido.")
		}
		if err != nil {
			return tokenResponse{}, err
		}
		return a.panelSession(ctx, tx, u)
	})
}
