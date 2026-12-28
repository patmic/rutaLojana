package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
)

type customer struct {
	ID        string    `json:"customer_id" db:"customer_id"`
	Email     string    `json:"email" db:"email"`
	Name      string    `json:"name" db:"name"`
	Phone     string    `json:"phone" db:"phone"`
	FirstSeen time.Time `json:"first_seen" db:"first_seen"`
	LastSeen  time.Time `json:"last_seen" db:"last_seen"`

	BlockedAt     *time.Time `json:"blocked_at" db:"blocked_at"`
	BlockedReason string     `json:"blocked_reason" db:"blocked_reason"`
}

type customerAccount struct {
	ID        string    `json:"customer_id" db:"customer_id"`
	Email     string    `json:"email" db:"email"`
	Name      string    `json:"name" db:"name"`
	Phone     string    `json:"phone" db:"phone"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

const accountCols = `customer_id::text, email, name, phone, created_at`

// customerSession emite una sesión que vale en toda la ruta, por eso no lleva
// negocio. Qué puede hacer en cada uno lo decide el gateway.
func (a *API) customerSession(c customerAccount) (tokenResponse, error) {
	claims := auth.Claims{Role: auth.Customer, Email: c.Email, Name: c.Name, Phone: c.Phone}
	claims.Subject = c.ID
	return a.issue(claims, time.Duration(config.Int("CUSTOMER_SESSION_DAYS", 365))*24*time.Hour)
}

func validPerson(name, phone string) bool {
	return name != "" && len(name) <= 120 && phoneRe.MatchString(phone)
}

// findOrCreateCustomer recibe un correo ya comprobado. Si es nuevo, crea la cuenta
// con nombre y celular; si faltan, los pide con profile_required.
func findOrCreateCustomer(ctx context.Context, tx pgx.Tx, email, name, phone string) (customerAccount, error) {
	c, err := db.One[customerAccount](ctx, tx, `SELECT `+accountCols+` FROM tenancy.customers WHERE lower(email) = $1`, email)
	if !errors.Is(err, pgx.ErrNoRows) {
		return c, err
	}
	name = strings.TrimSpace(name)
	if !validPerson(name, phone) {
		return c, httpx.NewError(http.StatusUnprocessableEntity, "profile_required", "Para crear tu cuenta escribe tu nombre y tu celular con código de país.")
	}
	return db.One[customerAccount](ctx, tx, `INSERT INTO tenancy.customers (email, name, phone) VALUES ($1, $2, $3)
		RETURNING `+accountCols, email, name, phone)
}

// enter abre la cuenta de un correo ya comprobado y anota la visita al negocio.
func (a *API) enter(ctx context.Context, tx pgx.Tx, tenantID, email, name, phone string) (tokenResponse, error) {
	if tenantID != "" {
		if err := requireActive(ctx, tx, tenantID); err != nil {
			return tokenResponse{}, err
		}
	}
	c, err := findOrCreateCustomer(ctx, tx, email, name, phone)
	if err != nil {
		return tokenResponse{}, err
	}
	if tenantID != "" {
		if _, err := visit(ctx, tx, tenantID, c.ID); err != nil {
			return tokenResponse{}, err
		}
	}
	return a.customerSession(c)
}

type visitInfo struct {
	Blocked bool `json:"blocked" db:"blocked"`
}

// visit anota que el cliente usó el negocio y dice si está bloqueado en él.
func visit(ctx context.Context, tx pgx.Tx, tenantID, customerID string) (visitInfo, error) {
	return db.One[visitInfo](ctx, tx, `INSERT INTO tenancy.tenant_customers (tenant_id, customer_id)
		SELECT $1, customer_id FROM tenancy.customers WHERE customer_id = $2
		ON CONFLICT (tenant_id, customer_id) DO UPDATE SET last_seen = now()
		RETURNING blocked_at IS NOT NULL AS blocked`, tenantID, customerID)
}

func (a *API) customerVisit(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (visitInfo, error) {
		return visit(ctx, tx, chi.URLParam(r, "tenant"), chi.URLParam(r, "customer"))
	})
}

// ---- Cuenta propia del cliente -----------------------------------------------

func (a *API) loadCustomer(ctx context.Context, tx pgx.Tx, r *http.Request) (customerAccount, error) {
	c, err := db.One[customerAccount](ctx, tx, `SELECT `+accountCols+` FROM tenancy.customers WHERE customer_id = $1`, auth.From(r.Context()).Subject)
	if errors.Is(err, pgx.ErrNoRows) {
		err = httpx.NewError(http.StatusUnauthorized, "unauthorized", "Esta cuenta ya no existe.")
	}
	return c, err
}

func (a *API) getAccount(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (customerAccount, error) {
		return a.loadCustomer(ctx, tx, r)
	})
}

func (a *API) refreshCustomer(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		c, err := a.loadCustomer(ctx, tx, r)
		if err != nil {
			return tokenResponse{}, err
		}
		return a.customerSession(c)
	})
}

func (a *API) updateAccount(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if !validPerson(in.Name, in.Phone) {
		return httpx.Invalid("Escribe tu nombre y tu celular con código de país.")
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		c, err := db.One[customerAccount](ctx, tx, `UPDATE tenancy.customers SET name = $2, phone = $3 WHERE customer_id = $1
			RETURNING `+accountCols, auth.From(r.Context()).Subject, in.Name, in.Phone)
		if err != nil {
			return tokenResponse{}, err
		}
		return a.customerSession(c)
	})
}

// deleteAccount quita primero los datos que guardan los demás servicios. Si uno
// falla, la cuenta sigue y se puede repetir: cada paso da el mismo resultado.
func (a *API) deleteAccount(w http.ResponseWriter, r *http.Request) error {
	id := auth.From(r.Context()).Subject
	for _, base := range a.customerData {
		if err := a.forget(r.Context(), base, id); err != nil {
			return err
		}
	}
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `WITH gone AS (DELETE FROM tenancy.customers WHERE customer_id = $1 RETURNING lower(email) AS email)
			DELETE FROM tenancy.customer_links USING gone WHERE customer_links.email = gone.email`, id)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

func (a *API) forget(ctx context.Context, base, id string) error {
	unavailable := httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "No pudimos borrar tu cuenta ahora. Intenta de nuevo en unos minutos.")
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, base+"/internal/customers/"+url.PathEscape(id), nil)
	if err != nil {
		return err
	}
	req.Header.Set(httpx.TraceHeader, logging.FromContext(ctx).TraceID)
	res, err := a.http.Do(req)
	if err != nil {
		slog.ErrorContext(ctx, "no se pudieron borrar los datos del cliente", "error", err.Error())
		return unavailable
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case http.StatusNoContent:
		return nil
	case http.StatusConflict:
		var e httpx.Error
		if json.NewDecoder(res.Body).Decode(&e) == nil {
			return httpx.NewError(http.StatusConflict, e.Code, e.Message)
		}
	}
	return unavailable
}

// ---- Clientes de un negocio ---------------------------------------------------

const customerCols = `c.customer_id::text, c.email, c.name, c.phone, tc.first_seen, tc.last_seen, tc.blocked_at, tc.blocked_reason`

func (a *API) blockCustomer(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Blocked bool   `json:"blocked"`
		Reason  string `json:"reason"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Reason) > 200 {
		return httpx.Invalid("El motivo admite hasta 200 caracteres.")
	}
	if !in.Blocked {
		in.Reason = ""
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (customer, error) {
		return db.One[customer](ctx, tx, `UPDATE tenancy.tenant_customers tc
			SET blocked_at = CASE WHEN $3 THEN coalesce(blocked_at, now()) END, blocked_reason = $4
			FROM tenancy.customers c WHERE c.customer_id = tc.customer_id AND tc.tenant_id = $1 AND tc.customer_id = $2
			RETURNING `+customerCols, chi.URLParam(r, "tenant"), chi.URLParam(r, "customer"), in.Blocked, strings.TrimSpace(in.Reason))
	})
}

func (a *API) listCustomers(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]customer, error) {
		return db.List[customer](ctx, tx, `SELECT `+customerCols+`
			FROM tenancy.tenant_customers tc JOIN tenancy.customers c USING (customer_id)
			WHERE tc.tenant_id = $1 ORDER BY tc.last_seen DESC LIMIT 500`, chi.URLParam(r, "tenant"))
	})
}
