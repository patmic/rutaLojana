package api

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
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
	tenantID := r.Header.Get(httpx.TenantHeader)
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		return err
	}
	code := fmt.Sprintf("%06d", n)
	var business string
	err = a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		if err := requireActive(r.Context(), tx, tenantID); err != nil {
			return err
		}
		if err := tx.QueryRow(r.Context(), `SELECT display_name FROM tenancy.tenants WHERE tenant_id = $1`, tenantID).Scan(&business); err != nil {
			return err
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
	Blocked   bool      `json:"blocked" db:"blocked"`
}

const customerCols = `c.customer_id::text, c.email, c.name, c.phone, tc.first_seen, tc.last_seen, tc.blocked_at IS NOT NULL AS blocked`

type customerAccount struct {
	ID    string `db:"customer_id"`
	Email string `db:"email"`
	Name  string `db:"name"`
	Phone string `db:"phone"`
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
		if err := requireActive(ctx, tx, tenantID); err != nil {
			return tokenResponse{}, err
		}
		c, err := db.One[customerAccount](ctx, tx, `SELECT customer_id::text, email, name, phone FROM tenancy.customers WHERE lower(email) = $1`, email)
		if errors.Is(err, pgx.ErrNoRows) {
			in.Name = strings.TrimSpace(in.Name)
			if in.Name == "" || len(in.Name) > 120 || !phoneRe.MatchString(in.Phone) {
				return tokenResponse{}, httpx.NewError(http.StatusUnprocessableEntity, "profile_required", "Para crear tu cuenta escribe tu nombre y tu celular con código de país.")
			}
			c, err = db.One[customerAccount](ctx, tx, `INSERT INTO tenancy.customers (email, name, phone) VALUES ($1, $2, $3)
				RETURNING customer_id::text, email, name, phone`, email, in.Name, in.Phone)
		}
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
		if _, err := tx.Exec(ctx, `INSERT INTO tenancy.tenant_customers (tenant_id, customer_id) VALUES ($1, $2)
			ON CONFLICT (tenant_id, customer_id) DO UPDATE SET last_seen = now()`, tenantID, c.ID); err != nil {
			return tokenResponse{}, err
		}
		return a.customerSession(ctx, tx, tenantID, c)
	})
}

func (a *API) customerSession(ctx context.Context, tx pgx.Tx, tenantID string, c customerAccount) (tokenResponse, error) {
	info, err := loadAccess(ctx, tx, tenantID)
	if err != nil {
		return tokenResponse{}, err
	}
	claims := auth.Claims{Role: auth.Customer, TenantID: tenantID, Modules: info.Modules, Email: c.Email, Name: c.Name, Phone: c.Phone}
	claims.Subject = c.ID
	return a.issue(claims, time.Duration(config.Int("CUSTOMER_SESSION_DAYS", 365))*24*time.Hour)
}

// renewCustomer cambia un token vigente por uno nuevo. El sitio la llama en cada
// visita, así que solo se pide otro código en otro equipo, al cerrar sesión o tras
// CUSTOMER_SESSION_DAYS sin entrar.
func (a *API) renewCustomer(w http.ResponseWriter, r *http.Request) error {
	me := auth.From(r.Context())
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		if err := requireActive(ctx, tx, me.TenantID); err != nil {
			return tokenResponse{}, err
		}
		c, err := db.One[customerAccount](ctx, tx, `UPDATE tenancy.tenant_customers tc SET last_seen = now()
			FROM tenancy.customers c WHERE c.customer_id = tc.customer_id AND tc.tenant_id = $1 AND tc.customer_id = $2
			RETURNING c.customer_id::text, c.email, c.name, c.phone`, me.TenantID, me.Subject)
		if errors.Is(err, pgx.ErrNoRows) {
			return tokenResponse{}, httpx.NewError(http.StatusUnauthorized, "unauthorized", "Esta cuenta ya no existe. Entra de nuevo.")
		}
		if err != nil {
			return tokenResponse{}, err
		}
		return a.customerSession(ctx, tx, me.TenantID, c)
	})
}

func (a *API) listCustomers(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]customer, error) {
		return db.List[customer](ctx, tx, `SELECT `+customerCols+`
			FROM tenancy.tenant_customers tc JOIN tenancy.customers c USING (customer_id)
			WHERE tc.tenant_id = $1 ORDER BY tc.last_seen DESC LIMIT 500`, chi.URLParam(r, "tenant"))
	})
}

// blockCustomer impide pedir, reservar y ver cupones en este negocio. No toca la cuenta
// ni lo que el cliente ya tenía en curso.
func (a *API) blockCustomer(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Blocked *bool `json:"blocked"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Blocked == nil {
		return httpx.Invalid("Indica si el cliente queda bloqueado.")
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (customer, error) {
		return db.One[customer](ctx, tx, `UPDATE tenancy.tenant_customers tc
			SET blocked_at = CASE WHEN $3 THEN coalesce(tc.blocked_at, now()) END
			FROM tenancy.customers c
			WHERE c.customer_id = tc.customer_id AND tc.tenant_id = $1 AND tc.customer_id = $2
			RETURNING `+customerCols, chi.URLParam(r, "tenant"), chi.URLParam(r, "customer"), *in.Blocked)
	})
}
