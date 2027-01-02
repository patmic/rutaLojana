package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"localidad/backend/shared/config"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

const (
	linkTTL             = 24 * time.Hour
	linkResend          = 45 * time.Second
	minCustomerPassword = 8
)

var errLink = httpx.NewError(http.StatusNotFound, "invalid_link", "Este enlace ya se usó o venció. Pide otro desde Entrar.")

func hashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

// linkMail arma el correo de aceptación. Con choose, la persona elige su
// contraseña al abrir el enlace.
func linkMail(base, token, business string, choose bool) (subject, body string) {
	link := strings.TrimRight(base, "/") + "/#/aceptar/" + token
	end := "\n\nEl enlace vence en 24 horas y sirve una vez.\nSi no fuiste tú, ignora este correo: no pasa nada.\n\nRuta Lojana\n"
	if choose {
		return "Elige tu contraseña de Ruta Lojana",
			"Hola:\n\nPara elegir tu contraseña y entrar a " + business + ", abre este enlace:\n\n" + link + end
	}
	return "Acepta tu cuenta de Ruta Lojana",
		"Hola:\n\nCreaste una cuenta con este correo para entrar a " + business + ". Para aceptarla, abre este enlace:\n\n" + link + end
}

func (a *API) registerCustomer(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	hash, err := hashSecret(in.Password, minCustomerPassword)
	if err != nil {
		return err
	}
	return a.sendLink(w, r, in.Email, &hash)
}

func (a *API) recoverCustomer(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email string `json:"email"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.sendLink(w, r, in.Email, nil)
}

// sendLink responde igual exista o no la cuenta, para no revelar quién es cliente.
func (a *API) sendLink(w http.ResponseWriter, r *http.Request, email string, hash *string) error {
	email = strings.ToLower(strings.TrimSpace(email))
	if !validEmail(email) {
		return httpx.Invalid("El correo no es válido.")
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	// Sin negocio, la persona entra desde el portal.
	tenantID, business := r.Header.Get(httpx.TenantHeader), "Ruta Lojana"
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		ctx := r.Context()
		if tenantID != "" {
			if err := requireActive(ctx, tx, tenantID); err != nil {
				return err
			}
			if err := tx.QueryRow(ctx, `SELECT display_name FROM tenancy.tenants WHERE tenant_id = $1`, tenantID).Scan(&business); err != nil {
				return err
			}
		}
		// Dos pedidos a la vez para el mismo correo envían uno solo.
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext($1))`, email); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM tenancy.customer_links WHERE expires_at < now()`); err != nil {
			return err
		}
		var recent, exists bool
		if err := tx.QueryRow(ctx, `SELECT
			EXISTS (SELECT 1 FROM tenancy.customer_links WHERE email = $1 AND sent_at > now() - make_interval(secs => $2)),
			EXISTS (SELECT 1 FROM tenancy.customers WHERE lower(email) = $1)`, email, linkResend.Seconds()).Scan(&recent, &exists); err != nil {
			return err
		}
		if recent {
			return httpx.NewError(http.StatusTooManyRequests, "link_recently_sent", "Ya te enviamos un correo. Espera un momento antes de pedir otro.")
		}
		if exists {
			// Quien escribe un correo ajeno no puede fijarle la contraseña a esa cuenta.
			hash = nil
		}
		_, err := tx.Exec(ctx, `INSERT INTO tenancy.customer_links (token_hash, email, password_hash, tenant_id, expires_at)
			VALUES ($1, $2, $3, nullif($4, ''), now() + make_interval(secs => $5))`,
			hashToken(token), email, hash, tenantID, linkTTL.Seconds())
		return err
	})
	if err != nil {
		return err
	}
	subject, body := linkMail(config.String("APP_URL", "http://localhost:4100"), token, business, hash == nil)
	if err := a.mailer.Send(email, subject, body); err != nil {
		slog.ErrorContext(r.Context(), "no se pudo enviar el correo", "error", err.Error())
		// Sin correo no hay enlace que esperar: se permite reintentar enseguida.
		_ = a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
			_, err := tx.Exec(r.Context(), `DELETE FROM tenancy.customer_links WHERE token_hash = $1`, hashToken(token))
			return err
		})
		return httpx.NewError(http.StatusBadGateway, "mail_failed", "No pudimos enviar el correo. Intenta de nuevo.")
	}
	httpx.JSON(w, http.StatusAccepted, map[string]int{"resend_after": int(linkResend.Seconds())})
	return nil
}

func (a *API) loginCustomer(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	email := strings.ToLower(strings.TrimSpace(in.Email))
	matches := func(hash string) bool {
		return bcrypt.CompareHashAndPassword([]byte(hash), []byte(in.Password)) == nil
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		wrong := httpx.NewError(http.StatusUnauthorized, "invalid_credentials", "El correo o la contraseña no son correctos.")
		var hash string
		err := tx.QueryRow(ctx, `SELECT password_hash FROM tenancy.customers WHERE lower(email) = $1 AND password_hash IS NOT NULL`, email).Scan(&hash)
		if errors.Is(err, pgx.ErrNoRows) {
			// Quizá se registró y falta aceptar. Solo se le dice a quien sabe la contraseña.
			err = tx.QueryRow(ctx, `SELECT password_hash FROM tenancy.customer_links
				WHERE email = $1 AND password_hash IS NOT NULL AND expires_at > now() ORDER BY sent_at DESC LIMIT 1`, email).Scan(&hash)
			if errors.Is(err, pgx.ErrNoRows) {
				hash, err = string(dummyHash), nil
			}
			if err != nil {
				return tokenResponse{}, err
			}
			if !matches(hash) || hash == string(dummyHash) {
				return tokenResponse{}, wrong
			}
			return tokenResponse{}, httpx.NewError(http.StatusForbidden, "email_unconfirmed", "Falta aceptar tu cuenta desde el correo que te enviamos.")
		}
		if err != nil {
			return tokenResponse{}, err
		}
		if !matches(hash) {
			return tokenResponse{}, wrong
		}
		return a.enter(ctx, tx, r.Header.Get(httpx.TenantHeader), email, "", "")
	})
}

type linkInfo struct {
	Email    string  `json:"email" db:"email"`
	TenantID *string `json:"tenant_id" db:"tenant_id"`
	// Lo que falta para terminar.
	NeedsPassword bool `json:"needs_password" db:"needs_password"`
	NeedsProfile  bool `json:"needs_profile" db:"needs_profile"`
}

const linkCols = `l.email, l.tenant_id::text, c.customer_id IS NULL AS needs_profile,
	(l.password_hash IS NULL OR c.customer_id IS NOT NULL) AS needs_password`

// readLink dice qué falta, sin gastar el enlace: algunos correos abren los
// enlaces por su cuenta para revisarlos, y eso no debe aceptar nada.
func (a *API) readLink(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Token string `json:"token"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (linkInfo, error) {
		return findLink(ctx, tx, in.Token, "")
	})
}

func findLink(ctx context.Context, tx pgx.Tx, token, lock string) (linkInfo, error) {
	l, err := db.One[linkInfo](ctx, tx, `SELECT `+linkCols+` FROM tenancy.customer_links l
		LEFT JOIN tenancy.customers c ON lower(c.email) = l.email
		WHERE l.token_hash = $1 AND l.expires_at > now() `+lock, hashToken(token))
	if errors.Is(err, pgx.ErrNoRows) {
		err = errLink
	}
	return l, err
}

// acceptLink crea la cuenta o le cambia la contraseña, e inicia sesión. Si falta
// un dato, el enlace sigue sirviendo.
func (a *API) acceptLink(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Token    string `json:"token"`
		Password string `json:"password"`
		Name     string `json:"name"`
		Phone    string `json:"phone"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		// Con el candado, el enlace solo lo gasta una de dos peticiones.
		l, err := findLink(ctx, tx, in.Token, "FOR UPDATE OF l")
		if err != nil {
			return tokenResponse{}, err
		}
		var hash string
		if l.NeedsPassword {
			hash, err = hashSecret(in.Password, minCustomerPassword)
		} else {
			err = tx.QueryRow(ctx, `SELECT password_hash FROM tenancy.customer_links WHERE token_hash = $1`, hashToken(in.Token)).Scan(&hash)
		}
		if err != nil {
			return tokenResponse{}, err
		}
		c, err := findOrCreateCustomer(ctx, tx, l.Email, in.Name, in.Phone)
		if err != nil {
			return tokenResponse{}, err
		}
		if _, err := tx.Exec(ctx, `UPDATE tenancy.customers SET password_hash = $2 WHERE customer_id = $1`, c.ID, hash); err != nil {
			return tokenResponse{}, err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM tenancy.customer_links WHERE email = $1`, l.Email); err != nil {
			return tokenResponse{}, err
		}
		if l.TenantID != nil {
			if _, err := visit(ctx, tx, *l.TenantID, c.ID); err != nil {
				return tokenResponse{}, err
			}
		}
		return a.customerSession(c)
	})
}
