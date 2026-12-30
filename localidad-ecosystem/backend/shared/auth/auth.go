// Package auth emite y valida los JWT, y decide qué negocio puede usar cada rol.
package auth

import (
	"context"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"localidad/backend/shared/config"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
)

type Role string

const (
	Superadmin  Role = "superadmin"   // equipo de Ruta Lojana: accede a todos los negocios
	TenantAdmin Role = "tenant_admin" // administrador de un solo negocio
	TenantStaff Role = "tenant_staff" // equipo del negocio: atiende, pero no cambia ajustes
	Customer    Role = "customer"     // cliente con cuenta: una sola para toda la ruta
	Visitor     Role = "visitor"      // quien mira el sitio sin iniciar sesión
)

// Puestos del equipo de un negocio.
const (
	Dispatch  = "despacho"  // el pedido completo: confirmar, cocina, entrega y cobro, con el código de premios y la caja
	Floor     = "salon"     // pedidos, reservas y premios
	Reception = "recepcion" // recibe y sienta: reservas y premios, sin tomar pedidos ni cobrar
	Kitchen   = "cocina"    // solo el tablero de cocina
)

type Claims struct {
	Role     Role     `json:"role"`
	TenantID string   `json:"tenant_id,omitempty"`
	Modules  []string `json:"modules,omitempty"`
	Email    string   `json:"email,omitempty"`
	Name     string   `json:"name,omitempty"`
	Phone    string   `json:"phone,omitempty"`
	Job      string   `json:"job,omitempty"` // puesto principal, solo para el equipo
	// OtherJobs son los demás puestos que cubre: sus permisos se suman a los del principal.
	OtherJobs []string `json:"other_jobs,omitempty"`
	Places    []string `json:"places,omitempty"` // locales donde trabaja; vacío, todos
	// Guest pidió en su mesa sin crear una cuenta. Vale para un solo negocio y solo para pedir.
	Guest bool `json:"guest,omitempty"`
	jwt.RegisteredClaims
}

// CanManage indica si puede administrar negocios (el suyo o cualquiera).
func (c *Claims) CanManage() bool { return c.Role == Superadmin || c.Role == TenantAdmin }

// CanAccess indica si puede operar sobre ese negocio. La sesión de un cliente
// vale en toda la ruta: su token no lleva negocio, y cada servicio le muestra
// solo lo suyo.
func (c *Claims) CanAccess(tenantID string) bool {
	if tenantID == "" {
		return false
	}
	return c.Role == Superadmin || c.TenantID == tenantID || (c.Role == Customer && c.TenantID == "")
}

// Does indica si alguno de sus puestos está entre los indicados.
func (c *Claims) Does(jobs ...string) bool {
	return slices.Contains(jobs, c.Job) || slices.ContainsFunc(c.OtherJobs, func(j string) bool { return slices.Contains(jobs, j) })
}

type Tokens struct {
	secret []byte
	issuer string
}

func NewTokens(secret, issuer string) *Tokens { return &Tokens{[]byte(secret), issuer} }

func TokensFromEnv() *Tokens {
	secret := config.Must("JWT_SECRET")
	if len(secret) < 32 {
		panic("JWT_SECRET debe tener al menos 32 caracteres")
	}
	return NewTokens(secret, config.String("JWT_ISSUER", "localidad-ecosystem"))
}

func (t *Tokens) Issue(c Claims, ttl time.Duration) (string, error) {
	now := time.Now()
	c.Issuer = t.issuer
	c.IssuedAt = jwt.NewNumericDate(now)
	c.ExpiresAt = jwt.NewNumericDate(now.Add(ttl))
	return jwt.NewWithClaims(jwt.SigningMethodHS256, c).SignedString(t.secret)
}

func (t *Tokens) Parse(raw string) (*Claims, error) { return t.parse(raw, 0) }

func (t *Tokens) parse(raw string, late time.Duration) (*Claims, error) {
	var c Claims
	_, err := jwt.ParseWithClaims(raw, &c, func(*jwt.Token) (any, error) { return t.secret, nil },
		jwt.WithValidMethods([]string{"HS256"}), jwt.WithIssuer(t.issuer), jwt.WithExpirationRequired(), jwt.WithLeeway(late))
	if err != nil {
		return nil, err
	}
	return &c, nil
}

type claimsKey struct{}

func From(ctx context.Context) *Claims {
	c, _ := ctx.Value(claimsKey{}).(*Claims)
	return c
}

// Authenticate exige un JWT válido.
func (t *Tokens) Authenticate(next http.Handler) http.Handler {
	return t.authenticate(0, next)
}

// AuthenticateLate acepta también un token vencido hace poco. Es solo para cambiarlo por otro:
// quien lo usa vuelve a comprobar la cuenta en la base antes de dar el nuevo.
func (t *Tokens) AuthenticateLate(late time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler { return t.authenticate(late, next) }
}

func (t *Tokens) authenticate(late time.Duration, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok {
			httpx.WriteError(w, r, httpx.NewError(http.StatusUnauthorized, "unauthorized", "Falta el token de acceso."))
			return
		}
		claims, err := t.parse(raw, late)
		if err != nil {
			httpx.WriteError(w, r, httpx.NewError(http.StatusUnauthorized, "unauthorized", "El token no es válido o ya venció."))
			return
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), claimsKey{}, claims)))
	})
}

// RequireTenant exige X-Tenant-ID y que el token pueda usar ese negocio.
func RequireTenant(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get(httpx.TenantHeader)
		if !httpx.ValidTenantID(id) {
			httpx.WriteError(w, r, httpx.NewError(http.StatusBadRequest, "tenant_required", "Falta el encabezado X-Tenant-ID o no es válido."))
			return
		}
		if !From(r.Context()).CanAccess(id) {
			httpx.WriteError(w, r, forbidden())
			return
		}
		next.ServeHTTP(w, r)
	})
}

// RefuseGuests es para lo que exige una cuenta: el invitado de una mesa solo dio su nombre.
func RefuseGuests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if From(r.Context()).Guest {
			httpx.WriteError(w, r, NeedsAccount())
			return
		}
		next.ServeHTTP(w, r)
	})
}

func NeedsAccount() error {
	return httpx.NewError(http.StatusForbidden, "account_required", "Para eso entra con tu cuenta.")
}

func RequireRole(roles ...Role) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			for _, role := range roles {
				if From(r.Context()).Role == role {
					next.ServeHTTP(w, r)
					return
				}
			}
			httpx.WriteError(w, r, forbidden())
		})
	}
}

// RequireManager es para cambiar el negocio; RequireStaff, para atenderlo.
var (
	RequireManager = RequireRole(Superadmin, TenantAdmin)
	RequireStaff   = RequireRole(Superadmin, TenantAdmin, TenantStaff)
)

// RequireJob limita al equipo a los puestos indicados. No revisa los demás
// roles: va después de RequireRole.
func RequireJob(jobs ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if c := From(r.Context()); c.Role == TenantStaff && !c.Does(jobs...) {
				httpx.WriteError(w, r, forbidden())
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func forbidden() error {
	return httpx.NewError(http.StatusForbidden, "forbidden", "No tienes permiso para esta operación.")
}

// Tenant devuelve el negocio ya validado por RequireTenant.
func Tenant(r *http.Request) string { return logging.FromContext(r.Context()).TenantID }
