// Package api administra negocios, plantillas, módulos, cuentas y tokens.
package api

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/hours"
	"localidad/backend/shared/httpx"
)

type API struct {
	db     *db.DB
	tokens *auth.Tokens
	ttl    time.Duration
	mailer Mailer
	google *Google
	http   *http.Client
	// Servicios que guardan datos de clientes y deben borrarlos con la cuenta.
	customerData []string
}

func New(d *db.DB, t *auth.Tokens, ttl time.Duration, m Mailer, g *Google, customerData ...string) *API {
	return &API{d, t, ttl, m, g, &http.Client{Timeout: 10 * time.Second}, customerData}
}

func (a *API) Routes(r chi.Router) {
	// Solo para el gateway, que no publica /internal.
	r.Method("GET", "/internal/tenants/{tenant}/access", httpx.Handler(a.access))

	r.Method("POST", "/internal/tenants/{tenant}/customers/{customer}/visit", httpx.Handler(a.customerVisit))
	r.Method("GET", "/internal/domains", httpx.Handler(a.domains))

	r.Method("GET", "/api/public/resolve", httpx.Handler(a.resolve))
	r.Method("GET", "/api/public/sites", httpx.Handler(a.publicSites))
	r.Method("GET", "/api/public/routes", httpx.Handler(a.publicRoutes))
	r.Method("GET", "/api/public/site", httpx.Handler(a.publicSite))
	r.Method("GET", "/api/public/preview", httpx.Handler(a.preview))
	r.Method("GET", "/api/public/google", httpx.Handler(a.googleConfig))
	r.Method("POST", "/api/auth/login", httpx.Handler(a.login))
	r.Method("GET", "/api/auth/demo", httpx.Handler(a.demoProfiles))
	r.Method("POST", "/api/auth/demo", httpx.Handler(a.demoLogin))
	r.Method("POST", "/api/auth/visitor", httpx.Handler(a.visitor))
	r.Method("POST", "/api/auth/guest", httpx.Handler(a.guest))
	r.Method("POST", "/api/auth/customer/register", httpx.Handler(a.registerCustomer))
	r.Method("POST", "/api/auth/customer/recover", httpx.Handler(a.recoverCustomer))
	r.Method("POST", "/api/auth/customer/link", httpx.Handler(a.readLink))
	r.Method("POST", "/api/auth/customer/accept", httpx.Handler(a.acceptLink))
	r.Method("POST", "/api/auth/customer/login", httpx.Handler(a.loginCustomer))
	r.Method("POST", "/api/auth/customer/google", httpx.Handler(a.googleLogin))

	r.With(a.tokens.AuthenticateLate(keepSignedIn), auth.RequireStaff).Method("POST", "/api/auth/refresh", httpx.Handler(a.refresh))
	r.Group(func(r chi.Router) {
		r.Use(a.tokens.Authenticate)
		a.mountRoutes(r)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer), auth.RefuseGuests)
			r.Method("POST", "/api/auth/customer/refresh", httpx.Handler(a.refreshCustomer))
			r.Method("GET", "/api/auth/customer/me", httpx.Handler(a.getAccount))
			r.Method("PUT", "/api/auth/customer/me", httpx.Handler(a.updateAccount))
			r.Method("DELETE", "/api/auth/customer/me", httpx.Handler(a.deleteAccount))
			r.Method("GET", "/api/me/journey", httpx.Handler(a.getJourney))
			r.Method("PUT", "/api/me/journey", httpx.Handler(a.setJourney))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireStaff)
			r.Method("PUT", "/api/auth/password", httpx.Handler(a.changePassword))
			r.With(auth.RequireManager).Method("PUT", "/api/auth/name", httpx.Handler(a.changeName))
			r.With(ownTenant).Method("GET", "/api/tenants/{tenant}", httpx.Handler(a.getTenant))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Superadmin))
			r.Method("GET", "/api/billing", httpx.Handler(a.listBilling))
			r.Method("GET", "/api/billing/payments", httpx.Handler(a.listPayments))
			r.Method("PUT", "/api/tenants/{tenant}/billing", httpx.Handler(a.setBilling))
			r.Method("POST", "/api/tenants/{tenant}/billing/payments", httpx.Handler(a.addPayment))
			r.Method("POST", "/api/tenants/{tenant}/billing/payments/{payment}/void", httpx.Handler(a.voidPayment))
			r.Method("GET", "/api/featured", httpx.Handler(a.listFeatured))
			r.Method("POST", "/api/featured", httpx.Handler(a.createFeatured))
			r.Method("DELETE", "/api/featured/{id}", httpx.Handler(a.deleteFeatured))
			r.Method("GET", "/api/templates", httpx.Handler(a.listTemplates))
			r.Method("GET", "/api/tenants", httpx.Handler(a.listTenants))
			r.Method("POST", "/api/tenants", httpx.Handler(a.createTenant))
			r.Method("PUT", "/api/tenants/{tenant}/status", httpx.Handler(a.setStatus))
			r.Method("PUT", "/api/tenants/{tenant}/domain", httpx.Handler(a.setDomain))
			r.Method("PUT", "/api/tenants/{tenant}/modules/{module}", httpx.Handler(a.setModule))
			r.Method("GET", "/api/tenants/{tenant}/admins", httpx.Handler(a.listAdmins))
			r.Method("POST", "/api/tenants/{tenant}/admins", httpx.Handler(a.createAdmin))
			r.Method("PUT", "/api/tenants/{tenant}/admins/{user}", httpx.Handler(a.updateAdmin))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager, ownTenant)
			r.Method("GET", "/api/tenants/{tenant}/customers", httpx.Handler(a.listCustomers))
			r.Method("PUT", "/api/tenants/{tenant}/customers/{customer}/block", httpx.Handler(a.blockCustomer))
			r.Method("PUT", "/api/tenants/{tenant}/hours", httpx.Handler(a.setHours))
			r.Method("GET", "/api/tenants/{tenant}/locations", httpx.Handler(a.listLocations))
			r.Method("POST", "/api/tenants/{tenant}/locations", httpx.Handler(a.createLocation))
			r.Method("PUT", "/api/tenants/{tenant}/locations/{id}", httpx.Handler(a.updateLocation))
			r.Method("DELETE", "/api/tenants/{tenant}/locations/{id}", httpx.Handler(a.deleteLocation))
			r.Method("GET", "/api/tenants/{tenant}/staff", httpx.Handler(a.listStaff))
			r.Method("POST", "/api/tenants/{tenant}/staff", httpx.Handler(a.createStaff))
			r.Method("PUT", "/api/tenants/{tenant}/staff/{user}", httpx.Handler(a.updateStaff))
			r.Method("GET", "/api/tenants/{tenant}/billing", httpx.Handler(a.getBilling))
			r.Method("PUT", "/api/tenants/{tenant}/profile", httpx.Handler(a.setProfile))
			r.Method("PUT", "/api/tenants/{tenant}/config", httpx.Handler(a.setConfig))
		})
	})
}

// ownTenant limita al administrador de un negocio a la ruta de su negocio.
func ownTenant(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !auth.From(r.Context()).CanAccess(chi.URLParam(r, "tenant")) {
			httpx.WriteError(w, r, httpx.NewError(http.StatusForbidden, "forbidden", "No tienes permiso para esta operación."))
			return
		}
		next.ServeHTTP(w, r)
	})
}

var asSuper = db.Scope{Superadmin: true}

func scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	if c.Role == auth.Superadmin {
		return db.Scope{Superadmin: true, Actor: c.Email}
	}
	return db.Scope{TenantID: c.TenantID, Actor: c.Email}
}

func respond[T any](a *API, w http.ResponseWriter, r *http.Request, s db.Scope, status int, fn func(ctx context.Context, tx pgx.Tx) (T, error)) error {
	var out T
	err := a.db.Tx(r.Context(), s, func(tx pgx.Tx) (err error) {
		out, err = fn(r.Context(), tx)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, status, out)
	return nil
}

// ---- Sitio público ---------------------------------------------------------

type accessInfo struct {
	Status  string   `json:"status" db:"status"`
	Modules []string `json:"modules" db:"modules"`
}

func (a *API) access(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "tenant")
	return respond(a, w, r, db.Scope{TenantID: id}, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (accessInfo, error) {
		return loadAccess(ctx, tx, id)
	})
}

func loadAccess(ctx context.Context, tx pgx.Tx, id string) (accessInfo, error) {
	return db.One[accessInfo](ctx, tx, `SELECT status, ARRAY(SELECT module_key FROM tenancy.tenant_modules m
		WHERE m.tenant_id = t.tenant_id AND enabled ORDER BY module_key) AS modules
		FROM tenancy.tenants t WHERE tenant_id = $1`, id)
}

type siteSummary struct {
	TenantID    string   `json:"tenant_id" db:"tenant_id"`
	DisplayName string   `json:"display_name" db:"display_name"`
	ShortName   string   `json:"short_name" db:"short_name"`
	Subtitle    string   `json:"subtitle" db:"subtitle"`
	Color       string   `json:"color" db:"color"`
	Phone       *string  `json:"contact_phone" db:"contact_phone"`
	Domain      *string  `json:"domain" db:"domain"`
	Address     string   `json:"address" db:"address"`
	Latitude    *float64 `json:"latitude" db:"latitude"`
	Longitude   *float64 `json:"longitude" db:"longitude"`
	Modules     []string `json:"modules" db:"modules"`

	Category     string     `json:"category" db:"category"`
	WebsiteURL   *string    `json:"website_url" db:"website_url"`
	TemplateID   string     `json:"template_id" db:"template_id"`
	ImageURL     *string    `json:"image_url" db:"image_url"`
	OpeningHours hours.Week `json:"opening_hours" db:"opening_hours"`
	Locations    []location `json:"locations" db:"locations"`
	Promoted     bool       `json:"promoted" db:"promoted"`
}

// domains alimenta el CORS del gateway.
func (a *API) domains(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]string, error) {
		rows, err := tx.Query(ctx, `SELECT domain FROM tenancy.tenants WHERE domain IS NOT NULL AND status = 'active'`)
		if err != nil {
			return nil, err
		}
		out, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if out == nil {
			out = []string{}
		}
		return out, err
	})
}

type resolved struct {
	TenantID string `json:"tenant_id" db:"tenant_id"`
}

// resolve traduce el dominio propio de un negocio a su tenant_id.
func (a *API) resolve(w http.ResponseWriter, r *http.Request) error {
	// Caddy pregunta con ?domain= antes de pedir el certificado de un dominio propio.
	q := r.URL.Query()
	host := strings.TrimPrefix(strings.ToLower(cmp.Or(q.Get("host"), q.Get("domain"))), "www.")
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (resolved, error) {
		return db.One[resolved](ctx, tx, `SELECT tenant_id::text FROM tenancy.tenants WHERE domain = $1`, host)
	})
}

func (a *API) publicSites(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]siteSummary, error) {
		return db.List[siteSummary](ctx, tx, `SELECT t.tenant_id::text, t.display_name, t.short_name,
			coalesce(c.content #>> '{hero,subtitle}', '') AS subtitle, coalesce(c.theme #>> '{colors,primary}', '') AS color,
			t.contact_phone, t.domain, t.address, t.latitude, t.longitude,
			ARRAY(SELECT module_key FROM tenancy.tenant_modules m WHERE m.tenant_id = t.tenant_id AND enabled ORDER BY module_key) AS modules,
			t.category, t.website_url, t.template_id, c.content #>> '{hero,image_url}' AS image_url, t.opening_hours, `+locationsJSON+`,
			EXISTS (SELECT 1 FROM tenancy.featured f WHERE f.tenant_id = t.tenant_id AND now() BETWEEN f.starts_at AND f.ends_at) AS promoted
			FROM tenancy.tenants t JOIN tenancy.tenant_configs c USING (tenant_id)
			WHERE t.status = 'active' ORDER BY t.display_name`)
	})
}

type siteModule struct {
	Key      string          `json:"key"`
	Name     string          `json:"name"`
	Settings json.RawMessage `json:"settings"`
}

type site struct {
	TenantID    string       `json:"tenant_id" db:"tenant_id"`
	DisplayName string       `json:"display_name" db:"display_name"`
	ShortName   string       `json:"short_name" db:"short_name"`
	TemplateID  string       `json:"template_id" db:"template_id"`
	Phone       *string      `json:"contact_phone" db:"contact_phone"`
	Address     string       `json:"address" db:"address"`
	Latitude    *float64     `json:"latitude" db:"latitude"`
	Longitude   *float64     `json:"longitude" db:"longitude"`
	Category    string       `json:"category" db:"category"`
	WebsiteURL  *string      `json:"website_url" db:"website_url"`
	Theme       Theme        `json:"theme" db:"theme"`
	Content     Content      `json:"content" db:"content"`
	Modules     []siteModule `json:"modules" db:"modules"`

	OpeningHours hours.Week `json:"opening_hours" db:"opening_hours"`
	Locations    []location `json:"locations" db:"locations"`
}

func (a *API) publicSite(w http.ResponseWriter, r *http.Request) error {
	id := r.Header.Get(httpx.TenantHeader)
	return respond(a, w, r, db.Scope{TenantID: id}, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (site, error) {
		if err := requireActive(ctx, tx, id); err != nil {
			return site{}, err
		}
		return db.One[site](ctx, tx, `SELECT t.tenant_id::text, t.display_name, t.short_name, t.template_id, t.contact_phone, t.address, t.latitude, t.longitude, t.category, t.website_url, c.theme, c.content,
			t.opening_hours, `+locationsJSON+`,
			(SELECT coalesce(jsonb_agg(jsonb_build_object('key', m.module_key, 'name', m.name, 'settings', tm.settings) ORDER BY m.position), '[]')
			   FROM tenancy.tenant_modules tm JOIN tenancy.modules m USING (module_key)
			  WHERE tm.tenant_id = t.tenant_id AND tm.enabled) AS modules
			FROM tenancy.tenants t JOIN tenancy.tenant_configs c USING (tenant_id) WHERE t.tenant_id = $1`, id)
	})
}

func requireActive(ctx context.Context, tx pgx.Tx, id string) error {
	info, err := loadAccess(ctx, tx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return httpx.NotFound("No existe ese negocio.")
	}
	if err == nil && info.Status != "active" {
		return httpx.NewError(http.StatusForbidden, "tenant_unavailable", "Este negocio no está disponible por ahora.")
	}
	return err
}

// ---- Tokens ----------------------------------------------------------------

type tokenResponse struct {
	AccessToken string    `json:"access_token"`
	ExpiresIn   int       `json:"expires_in"`
	Role        auth.Role `json:"role"`
	TenantID    string    `json:"tenant_id"`
	Modules     []string  `json:"modules"`
	Email       string    `json:"email"`
	Name        string    `json:"name"`
	Phone       string    `json:"phone"`
	Job         string    `json:"job"`
	OtherJobs   []string  `json:"other_jobs"`
	// Locales donde trabaja, solo para el equipo. Vacío, todos.
	Places []string `json:"places"`
}

func (a *API) issue(c auth.Claims, ttl time.Duration) (tokenResponse, error) {
	raw, err := a.tokens.Issue(c, ttl)
	if c.Modules == nil {
		c.Modules = []string{}
	}
	if c.Places == nil {
		c.Places = []string{}
	}
	if c.OtherJobs == nil {
		c.OtherJobs = []string{}
	}
	return tokenResponse{raw, int(ttl.Seconds()), c.Role, c.TenantID, c.Modules, c.Email, c.Name, c.Phone, c.Job, c.OtherJobs, c.Places}, err
}

func (a *API) visitor(w http.ResponseWriter, r *http.Request) error {
	id := r.Header.Get(httpx.TenantHeader)
	return respond(a, w, r, db.Scope{TenantID: id}, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		if err := requireActive(ctx, tx, id); err != nil {
			return tokenResponse{}, err
		}
		info, err := loadAccess(ctx, tx, id)
		if err != nil {
			return tokenResponse{}, err
		}
		c := auth.Claims{Role: auth.Visitor, TenantID: id, Modules: info.Modules}
		c.Subject = "visitor"
		return a.issue(c, 30*time.Minute)
	})
}

// guest abre una sesión para pedir desde la mesa con solo el nombre. No crea una cuenta: no
// guarda nada de la persona, vale medio día, en un negocio, y el gateway solo la deja pedir.
func (a *API) guest(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Name = strings.TrimSpace(in.Name); in.Name == "" || len(in.Name) > 60 {
		return httpx.Invalid("Escribe tu nombre, para saber de quién es el pedido.")
	}
	id := r.Header.Get(httpx.TenantHeader)
	return respond(a, w, r, db.Scope{TenantID: id}, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		if err := requireActive(ctx, tx, id); err != nil {
			return tokenResponse{}, err
		}
		c := auth.Claims{Role: auth.Customer, TenantID: id, Name: in.Name, Guest: true}
		if err := tx.QueryRow(ctx, `SELECT gen_random_uuid()::text`).Scan(&c.Subject); err != nil {
			return tokenResponse{}, err
		}
		return a.issue(c, 12*time.Hour)
	})
}

type account struct {
	ID       string   `db:"user_id"`
	TenantID *string  `db:"tenant_id"`
	Email    string   `db:"email"`
	Hash     string   `db:"password_hash"`
	Role     string   `db:"role"`
	Name     string   `db:"name"`
	Job      *string  `db:"job"`
	Places   []string `db:"places"`
	Others   []string `db:"other_jobs"`
	// Una sesión anterior a esto ya no se renueva.
	Since *time.Time `db:"sessions_since"`
}

const userCols = `user_id::text, tenant_id::text, email, password_hash, role, name, job, places, other_jobs, sessions_since`

// Se compara contra este hash cuando el correo no existe, para que la respuesta
// tarde lo mismo y no revele qué cuentas hay.
var dummyHash, _ = bcrypt.GenerateFromPassword([]byte("no-existe"), bcrypt.DefaultCost)

func (a *API) login(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Profile  string `json:"profile"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		wrong := httpx.NewError(http.StatusUnauthorized, "invalid_credentials", "El correo o la contraseña no son correctos.")
		u, err := db.One[account](ctx, tx, `SELECT `+userCols+` FROM tenancy.users WHERE lower(email) = lower($1) AND is_active`, strings.TrimSpace(in.Email))
		if errors.Is(err, pgx.ErrNoRows) {
			_ = bcrypt.CompareHashAndPassword(dummyHash, []byte(in.Password))
			return tokenResponse{}, wrong
		}
		if err != nil {
			return tokenResponse{}, err
		}
		if bcrypt.CompareHashAndPassword([]byte(u.Hash), []byte(in.Password)) != nil {
			return tokenResponse{}, wrong
		}
		if err := applyProfile(&u, in.Profile); err != nil {
			return tokenResponse{}, err
		}
		return a.panelSession(ctx, tx, u)
	})
}

func (a *API) panelSession(ctx context.Context, tx pgx.Tx, u account) (tokenResponse, error) {
	c := auth.Claims{Role: auth.Role(u.Role), Email: u.Email, Name: u.Name, Places: u.Places, OtherJobs: u.Others}
	c.Subject = u.ID
	if u.Job != nil {
		c.Job = *u.Job
	}
	if u.TenantID != nil {
		// El administrador también entra si el negocio está suspendido o de baja: el
		// gateway lo limita entonces a consultar. Su equipo no entra.
		if c.Role != auth.TenantAdmin {
			if err := requireActive(ctx, tx, *u.TenantID); err != nil {
				return tokenResponse{}, err
			}
		}
		info, err := loadAccess(ctx, tx, *u.TenantID)
		if err != nil {
			return tokenResponse{}, err
		}
		c.TenantID, c.Modules = *u.TenantID, info.Modules
	}
	return a.issue(c, a.ttl)
}

func (a *API) ownUser(ctx context.Context, tx pgx.Tx, r *http.Request) (account, error) {
	u, err := db.One[account](ctx, tx, `SELECT `+userCols+` FROM tenancy.users WHERE user_id = $1 AND is_active`, auth.From(r.Context()).Subject)
	if errors.Is(err, pgx.ErrNoRows) {
		err = httpx.NewError(http.StatusUnauthorized, "unauthorized", "Tu acceso fue desactivado.")
	}
	return u, err
}

// keepSignedIn es cuánto puede pasar guardado un celular sin que haya que entrar otra vez:
// cubre los días libres del equipo. El token para trabajar sigue durando una hora.
const keepSignedIn = 7 * 24 * time.Hour

// refresh mantiene abierta la pantalla de la cocina, y la sesión de quien entra y sale de la
// app en su turno. Una cuenta desactivada, o con otra contraseña, ya no recibe un token nuevo.
func (a *API) refresh(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		u, err := a.ownUser(ctx, tx, r)
		if err != nil {
			return tokenResponse{}, err
		}
		c := auth.From(ctx)
		ended := httpx.NewError(http.StatusUnauthorized, "unauthorized", "Tu sesión terminó. Entra de nuevo.")
		if u.Since != nil && c.IssuedAt.Before(*u.Since) {
			return tokenResponse{}, ended
		}
		// Quien ve todos los negocios no se queda con la puerta abierta.
		if c.Role == auth.Superadmin && c.ExpiresAt.Before(time.Now()) {
			return tokenResponse{}, ended
		}
		if err := applyProfile(&u, currentProfile(auth.From(r.Context()))); err != nil {
			return tokenResponse{}, err
		}
		return a.panelSession(ctx, tx, u)
	})
}

// changeName guarda cómo se llama quien administra: es lo que queda en la bitácora y en
// la caja. Al equipo le pone nombre la gerencia, para que nadie firme como otro.
func (a *API) changeName(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Name string `json:"name"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Name = strings.TrimSpace(in.Name); in.Name == "" || len(in.Name) > 80 {
		return httpx.Invalid("Escribe tu nombre, de hasta 80 letras.")
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		u, err := a.ownUser(ctx, tx, r)
		if err != nil {
			return tokenResponse{}, err
		}
		if _, err := tx.Exec(ctx, `UPDATE tenancy.users SET name = $2 WHERE user_id = $1`, u.ID, in.Name); err != nil {
			return tokenResponse{}, err
		}
		u.Name = in.Name
		return a.panelSession(ctx, tx, u)
	})
}

// changePassword corta las sesiones abiertas en otros equipos, por si uno se perdió, y devuelve
// una nueva para seguir en este.
func (a *API) changePassword(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Current string `json:"current_password"`
		New     string `json:"new_password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	hash, err := hashPassword(in.New)
	if err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		u, err := a.ownUser(ctx, tx, r)
		if err != nil {
			return tokenResponse{}, err
		}
		if bcrypt.CompareHashAndPassword([]byte(u.Hash), []byte(in.Current)) != nil {
			return tokenResponse{}, httpx.Invalid("La contraseña actual no es correcta.")
		}
		if _, err := tx.Exec(ctx, `UPDATE tenancy.users SET password_hash = $2, sessions_since = date_trunc('second', now()) WHERE user_id = $1`, u.ID, hash); err != nil {
			return tokenResponse{}, err
		}
		if err := applyProfile(&u, currentProfile(auth.From(ctx))); err != nil {
			return tokenResponse{}, err
		}
		return a.panelSession(ctx, tx, u)
	})
}

// hashPassword es para las cuentas de administración y del equipo.
func hashPassword(p string) (string, error) { return hashSecret(p, 10) }

func hashSecret(p string, shortest int) (string, error) {
	// bcrypt ignora lo que pase de 72 bytes, así que se rechaza en lugar de truncar.
	if len(p) < shortest || len(p) > 72 {
		return "", httpx.Invalid(fmt.Sprintf("La contraseña debe tener entre %d y 72 caracteres.", shortest))
	}
	h, err := bcrypt.GenerateFromPassword([]byte(p), bcrypt.DefaultCost)
	return string(h), err
}

func validEmail(s string) bool {
	addr, err := mail.ParseAddress(s)
	return err == nil && addr.Address == s && len(s) <= 254
}

// ---- Negocios --------------------------------------------------------------

type tenant struct {
	TenantID     string    `json:"tenant_id" db:"tenant_id"`
	DisplayName  string    `json:"display_name" db:"display_name"`
	ShortName    string    `json:"short_name" db:"short_name"`
	ContactName  string    `json:"contact_name" db:"contact_name"`
	ContactEmail string    `json:"contact_email" db:"contact_email"`
	ContactPhone *string   `json:"contact_phone" db:"contact_phone"`
	Domain       *string   `json:"domain" db:"domain"`
	Address      string    `json:"address" db:"address"`
	Latitude     *float64  `json:"latitude" db:"latitude"`
	Longitude    *float64  `json:"longitude" db:"longitude"`
	Category     string    `json:"category" db:"category"`
	WebsiteURL   *string   `json:"website_url" db:"website_url"`
	TemplateID   string    `json:"template_id" db:"template_id"`
	Status       string    `json:"status" db:"status"`
	CreatedAt    time.Time `json:"created_at" db:"created_at"`
	Modules      []string  `json:"modules" db:"modules"`

	OpeningHours hours.Week `json:"opening_hours" db:"opening_hours"`
}

const tenantCols = `t.tenant_id::text, t.display_name, t.short_name, t.contact_name, t.contact_email, t.contact_phone, t.domain, t.address, t.latitude, t.longitude, t.category, t.website_url, t.template_id, t.status, t.created_at, t.opening_hours,
	ARRAY(SELECT module_key FROM tenancy.tenant_modules m WHERE m.tenant_id = t.tenant_id AND enabled ORDER BY module_key) AS modules`

func (a *API) listTenants(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]tenant, error) {
		return db.List[tenant](ctx, tx, `SELECT `+tenantCols+` FROM tenancy.tenants t ORDER BY t.display_name`)
	})
}

type templateRow struct {
	TemplateID  string          `json:"template_id" db:"template_id"`
	Name        string          `json:"name" db:"name"`
	Description string          `json:"description" db:"description"`
	Config      json.RawMessage `json:"config" db:"config"`
}

func (a *API) listTemplates(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]templateRow, error) {
		return db.List[templateRow](ctx, tx, `SELECT template_id, name, description, config FROM tenancy.templates WHERE is_active ORDER BY name`)
	})
}

type profile struct {
	DisplayName string `json:"display_name"`
	// Sin este dato, el que ya estaba guardado se conserva.
	ShortName    *string  `json:"short_name"`
	ContactName  string   `json:"contact_name"`
	ContactEmail string   `json:"contact_email"`
	ContactPhone *string  `json:"contact_phone"`
	Address      string   `json:"address"`
	Latitude     *float64 `json:"latitude"`
	Longitude    *float64 `json:"longitude"`
	Category     string   `json:"category"`
	WebsiteURL   *string  `json:"website_url"`
}

func (p *profile) validate() error {
	p.DisplayName, p.ContactName = strings.TrimSpace(p.DisplayName), strings.TrimSpace(p.ContactName)
	if p.DisplayName == "" || p.ContactName == "" || len(p.DisplayName) > 120 {
		return httpx.Invalid("Hacen falta el nombre del negocio y el de su contacto.")
	}
	if p.ShortName != nil {
		short := strings.TrimSpace(*p.ShortName)
		if p.ShortName = &short; utf8.RuneCountInString(short) > 24 {
			return httpx.Invalid("El nombre corto admite hasta 24 letras.")
		}
	}
	if !validEmail(p.ContactEmail) {
		return httpx.Invalid("El correo de contacto no es válido.")
	}
	if p.ContactPhone != nil && *p.ContactPhone == "" {
		p.ContactPhone = nil
	}
	if p.ContactPhone != nil && !phoneRe.MatchString(*p.ContactPhone) {
		return httpx.Invalid("El celular debe incluir el código de país, por ejemplo +593991234567.")
	}
	if p.Category = strings.TrimSpace(p.Category); utf8.RuneCountInString(p.Category) > 60 {
		return httpx.Invalid("El tipo de negocio admite hasta 60 letras.")
	}
	if p.WebsiteURL != nil && strings.TrimSpace(*p.WebsiteURL) == "" {
		p.WebsiteURL = nil
	}
	if p.WebsiteURL != nil {
		u, err := url.Parse(*p.WebsiteURL)
		if err != nil || u.Scheme != "https" || u.Host == "" || len(*p.WebsiteURL) > 300 {
			return httpx.Invalid("Pega la dirección completa de la web, por ejemplo https://tamallojano.com.")
		}
	}
	if (p.Latitude == nil) != (p.Longitude == nil) || len(p.Address) > 200 {
		return httpx.Invalid("La dirección o la ubicación en el mapa no son válidas.")
	}
	return nil
}

func (a *API) createTenant(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		profile
		TenantID      string `json:"tenant_id"`
		TemplateID    string `json:"template_id"`
		AdminEmail    string `json:"admin_email"`
		AdminPassword string `json:"admin_password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !httpx.ValidTenantID(in.TenantID) {
		return httpx.Invalid("El identificador admite de 3 a 63 letras minúsculas, números y guiones.")
	}
	if err := in.profile.validate(); err != nil {
		return err
	}
	if !validEmail(in.AdminEmail) {
		return httpx.Invalid("El correo del administrador no es válido.")
	}
	hash, err := hashPassword(in.AdminPassword)
	if err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (detail, error) {
		if _, err := tx.Exec(ctx, `INSERT INTO tenancy.tenants (tenant_id, display_name, contact_name, contact_email, contact_phone, template_id, address, latitude, longitude, category, website_url, short_name)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, coalesce($12, ''))`, in.TenantID, in.DisplayName, in.ContactName, in.ContactEmail, in.ContactPhone,
			in.TemplateID, in.Address, in.Latitude, in.Longitude, in.Category, in.WebsiteURL, in.ShortName); err != nil {
			return detail{}, err
		}
		if _, err := tx.Exec(ctx, `SELECT tenancy.clone_template($1)`, in.TenantID); err != nil {
			return detail{}, err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO tenancy.users (tenant_id, email, password_hash, role)
			VALUES ($1, $2, $3, 'tenant_admin')`, in.TenantID, in.AdminEmail, hash); err != nil {
			return detail{}, err
		}
		return loadDetail(ctx, tx, in.TenantID)
	})
}

type tenantModule struct {
	Key         string          `json:"key" db:"key"`
	Name        string          `json:"name" db:"name"`
	Description string          `json:"description" db:"description"`
	Enabled     bool            `json:"enabled" db:"enabled"`
	Settings    json.RawMessage `json:"settings" db:"settings"`
}

type statusChange struct {
	OldStatus *string   `json:"old_status" db:"old_status"`
	NewStatus string    `json:"new_status" db:"new_status"`
	Actor     string    `json:"actor" db:"actor"`
	ChangedAt time.Time `json:"changed_at" db:"changed_at"`
}

type configRow struct {
	Theme   Theme   `json:"theme" db:"theme"`
	Content Content `json:"content" db:"content"`
}

type detail struct {
	tenant
	configRow
	ModuleList []tenantModule `json:"module_list"`
	StatusLog  []statusChange `json:"status_log"`
	Locations  []location     `json:"locations"`
}

func loadDetail(ctx context.Context, tx pgx.Tx, id string) (d detail, err error) {
	if d.tenant, err = db.One[tenant](ctx, tx, `SELECT `+tenantCols+` FROM tenancy.tenants t WHERE t.tenant_id = $1`, id); err != nil {
		return d, err
	}
	if d.configRow, err = db.One[configRow](ctx, tx, `SELECT theme, content FROM tenancy.tenant_configs WHERE tenant_id = $1`, id); err != nil {
		return d, err
	}
	if d.Locations, err = db.List[location](ctx, tx, `SELECT `+locationCols+` FROM tenancy.locations WHERE tenant_id = $1 ORDER BY position, name`, id); err != nil {
		return d, err
	}
	if d.ModuleList, err = db.List[tenantModule](ctx, tx, `SELECT m.module_key AS key, m.name, m.description,
		coalesce(tm.enabled, false) AS enabled, coalesce(tm.settings, '{}') AS settings
		FROM tenancy.modules m LEFT JOIN tenancy.tenant_modules tm ON tm.module_key = m.module_key AND tm.tenant_id = $1
		ORDER BY m.position`, id); err != nil {
		return d, err
	}
	d.StatusLog, err = db.List[statusChange](ctx, tx, `SELECT old_status, new_status, actor, changed_at
		FROM tenancy.tenant_status_log WHERE tenant_id = $1 ORDER BY log_id DESC LIMIT 20`, id)
	return d, err
}

func (a *API) getTenant(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (detail, error) {
		return loadDetail(ctx, tx, chi.URLParam(r, "tenant"))
	})
}

// change ejecuta una sentencia que debe tocar al menos una fila y devuelve el
// negocio actualizado.
func (a *API) change(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	id := chi.URLParam(r, "tenant")
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (detail, error) {
		tag, err := tx.Exec(ctx, sql, append([]any{id}, args...)...)
		if err != nil {
			return detail{}, err
		}
		if tag.RowsAffected() == 0 {
			return detail{}, httpx.NotFound("No existe ese negocio.")
		}
		return loadDetail(ctx, tx, id)
	})
}

func (a *API) setStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status string `json:"status"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.change(w, r, `UPDATE tenancy.tenants SET status = $2 WHERE tenant_id = $1`, in.Status)
}

var domainRe = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$`)

func (a *API) setDomain(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Domain *string `json:"domain"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Domain != nil {
		d := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(*in.Domain)), "www.")
		in.Domain = &d
		if d == "" {
			in.Domain = nil
		} else if !domainRe.MatchString(d) || len(d) > 253 {
			return httpx.Invalid("Escribe solo el dominio, por ejemplo tamallojano.com.")
		}
	}
	return a.change(w, r, `UPDATE tenancy.tenants SET domain = $2 WHERE tenant_id = $1`, in.Domain)
}

func (a *API) setModule(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Enabled bool `json:"enabled"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.change(w, r, `INSERT INTO tenancy.tenant_modules (tenant_id, module_key, enabled) VALUES ($1, $2, $3)
		ON CONFLICT (tenant_id, module_key) DO UPDATE SET enabled = excluded.enabled`, chi.URLParam(r, "module"), in.Enabled)
}

func (a *API) setProfile(w http.ResponseWriter, r *http.Request) error {
	var in profile
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	return a.change(w, r, `UPDATE tenancy.tenants SET display_name = $2, contact_name = $3, contact_email = $4, contact_phone = $5,
		address = $6, latitude = $7, longitude = $8, category = $9, website_url = $10, short_name = coalesce($11, short_name) WHERE tenant_id = $1`,
		in.DisplayName, in.ContactName, in.ContactEmail, in.ContactPhone, in.Address, in.Latitude, in.Longitude, in.Category, in.WebsiteURL, in.ShortName)
}

func (a *API) setConfig(w http.ResponseWriter, r *http.Request) error {
	var in configRow
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.Theme.validate(); err != nil {
		return err
	}
	if err := in.Content.validate(); err != nil {
		return err
	}
	return a.change(w, r, `UPDATE tenancy.tenant_configs SET theme = $2, content = $3 WHERE tenant_id = $1`, in.Theme, in.Content)
}

// ---- Administradores de negocio ---------------------------------------------

type admin struct {
	UserID    string    `json:"user_id" db:"user_id"`
	Email     string    `json:"email" db:"email"`
	IsActive  bool      `json:"is_active" db:"is_active"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

const adminCols = `user_id::text, email, is_active, created_at`

func (a *API) listAdmins(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]admin, error) {
		return db.List[admin](ctx, tx, `SELECT `+adminCols+` FROM tenancy.users WHERE tenant_id = $1 AND role = 'tenant_admin' ORDER BY email`, chi.URLParam(r, "tenant"))
	})
}

func (a *API) createAdmin(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !validEmail(in.Email) {
		return httpx.Invalid("El correo no es válido.")
	}
	hash, err := hashPassword(in.Password)
	if err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (admin, error) {
		return db.One[admin](ctx, tx, `INSERT INTO tenancy.users (tenant_id, email, password_hash, role)
			VALUES ($1, $2, $3, 'tenant_admin') RETURNING `+adminCols, chi.URLParam(r, "tenant"), in.Email, hash)
	})
}

// updateAdmin activa o desactiva la cuenta y, si llega una contraseña, la cambia.
func (a *API) updateAdmin(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		IsActive bool    `json:"is_active"`
		Password *string `json:"password"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var hash *string
	if in.Password != nil {
		h, err := hashPassword(*in.Password)
		if err != nil {
			return err
		}
		hash = &h
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (admin, error) {
		return db.One[admin](ctx, tx, `UPDATE tenancy.users SET is_active = $3, password_hash = coalesce($4, password_hash),
			sessions_since = CASE WHEN $4 IS NULL THEN sessions_since ELSE date_trunc('second', now()) END
			WHERE tenant_id = $1 AND user_id = $2 AND role = 'tenant_admin' RETURNING `+adminCols,
			chi.URLParam(r, "tenant"), chi.URLParam(r, "user"), in.IsActive, hash)
	})
}

// Bootstrap crea la cuenta del superAdmin y, en modo demostración, una de gerencia
// y una por puesto del equipo en cada negocio semilla. No toca cuentas que ya existen.
func (a *API) Bootstrap(ctx context.Context, superEmail, superPassword, demoPassword string) error {
	create := func(tx pgx.Tx, tenantID *string, email, password, role string, job *string, others []string, name string) error {
		hash, err := hashPassword(password)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `INSERT INTO tenancy.users (tenant_id, email, password_hash, role, job, name, other_jobs)
			SELECT $1::text, $2, $3, $4, $5, $6, coalesce($7::text[], '{}') WHERE $1::text IS NULL OR EXISTS (SELECT 1 FROM tenancy.tenants WHERE tenant_id = $1::text)
			ON CONFLICT DO NOTHING`, tenantID, email, hash, role, job, name, others)
		if err == nil && tag.RowsAffected() > 0 {
			slog.Info("cuenta creada", "role", role)
		}
		return err
	}
	return a.db.Tx(ctx, asSuper, func(tx pgx.Tx) error {
		if err := create(tx, nil, superEmail, superPassword, "superadmin", nil, nil, ""); err != nil {
			return err
		}
		if demoPassword == "" {
			return nil
		}
		for _, id := range demoTenants {
			if err := create(tx, &id, demoAdmin(id), demoPassword, "tenant_admin", nil, nil, ""); err != nil {
				return err
			}
			for _, s := range demoStaff {
				if err := create(tx, &id, demoAccount(s.key, id), demoPassword, "tenant_staff", &s.job, s.others, s.name); err != nil {
					return err
				}
			}
		}
		return nil
	})
}
