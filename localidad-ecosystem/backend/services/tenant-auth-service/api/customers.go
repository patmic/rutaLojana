package api

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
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

const (
	codeTTL     = 10 * time.Minute
	codeResend  = 45 * time.Second
	maxAttempts = 5
)

// El hash lleva el secreto del servidor: con solo la base de datos no se puede
// probar el millón de códigos posibles.
func hashCode(email, code string) string {
	mac := hmac.New(sha256.New, []byte(config.Must("JWT_SECRET")))
	mac.Write([]byte(email + "|" + code))
	return hex.EncodeToString(mac.Sum(nil))
}

// sendCode responde igual exista o no la cuenta, para no revelar quién es cliente.
func (a *API) sendCode(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email string `json:"email"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	if !validEmail(email) {
		return httpx.Invalid("El correo no es válido.")
	}
	// Sin negocio, la persona entra desde el portal.
	tenantID := r.Header.Get(httpx.TenantHeader)
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%06d", n)
	business := "Ruta Lojana"
	err = a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		if tenantID != "" {
			if err := requireActive(r.Context(), tx, tenantID); err != nil {
				return err
			}
			if err := tx.QueryRow(r.Context(), `SELECT display_name FROM tenancy.tenants WHERE tenant_id = $1`, tenantID).Scan(&business); err != nil {
				return err
			}
		}
		tag, err := tx.Exec(r.Context(), `INSERT INTO tenancy.login_codes (email, code_hash, expires_at)
			VALUES ($1, $2, now() + make_interval(secs => $3))
			ON CONFLICT (email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = now()
			WHERE login_codes.sent_at < now() - make_interval(secs => $4)`,
			email, hashCode(email, code), codeTTL.Seconds(), codeResend.Seconds())
		if err == nil && tag.RowsAffected() == 0 {
			return httpx.NewError(http.StatusTooManyRequests, "code_recently_sent", "Ya te enviamos un código. Espera un momento antes de pedir otro.")
		}
		return err
	})
	if err != nil {
		return err
	}
	if err := a.mailer.Send(email, code+" es tu código de Ruta Lojana",
		"Hola:\n\nTu código para entrar a "+business+" es "+code+".\nVence en 10 minutos.\n\nSi no lo pediste, ignora este correo.\n\nRuta Lojana\n"); err != nil {
		slog.ErrorContext(r.Context(), "no se pudo enviar el correo", "error", err.Error())
		// Sin correo no hay código que esperar: se permite reintentar enseguida.
		_ = a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
			_, err := tx.Exec(r.Context(), `DELETE FROM tenancy.login_codes WHERE email = $1`, email)
			return err
		})
		return httpx.NewError(http.StatusBadGateway, "mail_failed", "No pudimos enviar el correo. Intenta de nuevo.")
	}
	httpx.JSON(w, http.StatusAccepted, map[string]int{"resend_after": int(codeResend.Seconds())})
	return nil
}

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

// verifyCode inicia sesión. Si el correo es nuevo, pide nombre y celular sin
// gastar el código y crea la cuenta en la segunda llamada.
func (a *API) verifyCode(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email string `json:"email"`
		Code  string `json:"code"`
		Name  string `json:"name"`
		Phone string `json:"phone"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	tenantID := r.Header.Get(httpx.TenantHeader)
	wrong := httpx.NewError(http.StatusUnauthorized, "invalid_code", "El código no es correcto o ya venció.")

	// El intento se cuenta en su propia transacción: si lo que sigue falla, no se
	// deshace, y nadie puede probar códigos sin límite.
	var hash string
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `UPDATE tenancy.login_codes SET attempts = attempts + 1
			WHERE email = $1 AND expires_at > now() AND attempts < $2 RETURNING code_hash`, email, maxAttempts).Scan(&hash)
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return wrong
	}
	if err != nil {
		return err
	}
	if !hmac.Equal([]byte(hash), []byte(hashCode(email, strings.TrimSpace(in.Code)))) {
		return wrong
	}

	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		if tenantID != "" {
			if err := requireActive(ctx, tx, tenantID); err != nil {
				return tokenResponse{}, err
			}
		}
		c, err := findOrCreateCustomer(ctx, tx, email, in.Name, in.Phone)
		if err != nil {
			return tokenResponse{}, err
		}
		// El código se usa una sola vez, incluso con dos peticiones simultáneas.
		tag, err := tx.Exec(ctx, `DELETE FROM tenancy.login_codes WHERE email = $1 AND code_hash = $2`, email, hash)
		if err != nil {
			return tokenResponse{}, err
		}
		if tag.RowsAffected() == 0 {
			return tokenResponse{}, wrong
		}
		if tenantID != "" {
			if _, err := visit(ctx, tx, tenantID, c.ID); err != nil {
				return tokenResponse{}, err
			}
		}
		return a.customerSession(c)
	})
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
		_, err := tx.Exec(r.Context(), `DELETE FROM tenancy.customers WHERE customer_id = $1`, id)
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
