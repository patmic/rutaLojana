// Package api es la única entrada pública: CORS, límites de uso, validación de
// tokens y encabezados, estado del negocio y enrutamiento a los servicios.
package api

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"golang.org/x/time/rate"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/logging"
)

type Config struct {
	TenantAuthURL, CatalogURL, PromosURL, ReservationsURL, OrdersURL string
	LoyaltyURL, MediaURL, ObservabilityURL                           string
	AllowOrigins                                                     []string
	AllowOriginRegex                                                 string
	RatePerMinute, LoginPerMinute                                    int
	// Proxies propios delante del gateway. Solo a ellos se les cree la IP del cliente.
	TrustedProxies []netip.Prefix
}

type Gateway struct {
	ctx     context.Context
	tokens  *auth.Tokens
	cfg     Config
	access  *accessCache
	visits  *visitCache
	domains atomic.Pointer[map[string]bool]
}

func New(ctx context.Context, t *auth.Tokens, c Config) *Gateway {
	g := &Gateway{ctx: ctx, tokens: t, cfg: c, access: newAccessCache(c.TenantAuthURL), visits: newVisitCache(c.TenantAuthURL)}
	g.domains.Store(&map[string]bool{})
	go g.refreshDomains()
	return g
}

func (g *Gateway) Routes(r chi.Router) {
	r.Use(g.cors(), g.limit(g.cfg.RatePerMinute), checkTenantHeader)

	tenantAuth := proxy(g.cfg.TenantAuthURL)
	observability := proxy(g.cfg.ObservabilityURL)
	media := proxy(g.cfg.MediaURL)

	// Handle y no Method: la consulta previa de CORS llega con OPTIONS y debe
	// pasar por el middleware. Cada servicio rechaza los métodos que no usa.
	r.Handle("/api/public/*", tenantAuth)
	r.Handle("/api/public/ratings", proxy(g.cfg.OrdersURL))
	r.Handle("/api/public/cards/*", proxy(g.cfg.OrdersURL))
	r.Handle("/api/auth/visitor", tenantAuth)
	// Una mesa entera comparte la IP del wifi: el mismo margen que las cuentas de clientes.
	r.With(g.limit(3*g.cfg.LoginPerMinute)).Handle("/api/auth/guest", tenantAuth)
	login := g.limit(g.cfg.LoginPerMinute)
	r.With(login).Handle("/api/auth/login", tenantAuth)
	r.With(g.limit(3*g.cfg.LoginPerMinute)).Handle("/api/auth/demo", tenantAuth)
	r.With(login).Handle("/api/auth/password", tenantAuth)
	r.With(login).Handle("/api/auth/name", tenantAuth)
	r.Handle("/api/auth/refresh", tenantAuth)
	r.With(g.limit(g.cfg.LoginPerMinute)).Handle("/api/auth/customer/login", tenantAuth)
	// Más holgado: los clientes de un local comparten la IP de su wifi, y aquí no
	// se prueban contraseñas.
	r.With(g.limit(3*g.cfg.LoginPerMinute)).Handle("/api/auth/customer/*", tenantAuth)
	r.With(g.telemetryTenant).Handle("/api/telemetry", observability)
	r.With(g.telemetryTenant).Handle("/api/demand", observability)
	r.Handle(httpx.MediaPath+"*", media)

	r.Group(func(r chi.Router) {
		r.Use(g.tokens.Authenticate, g.activeAccount)
		r.Handle("/api/templates", tenantAuth)
		r.Handle("/api/tenants", tenantAuth)
		r.Handle("/api/tenants/*", tenantAuth)
		r.Handle("/api/routes", tenantAuth)
		r.Handle("/api/billing", tenantAuth)
		r.Handle("/api/billing/payments", tenantAuth)
		r.Handle("/api/featured", tenantAuth)
		r.Handle("/api/featured/*", tenantAuth)
		r.With(auth.RequireRole(auth.Superadmin)).Handle("/api/monitoring/*", observability)
		r.With(auth.RequireRole(auth.Superadmin)).Handle("/api/coupon-batches", proxy(g.cfg.OrdersURL))
		r.With(auth.RequireRole(auth.Superadmin)).Handle("/api/coupon-batches/*", proxy(g.cfg.OrdersURL))
		r.With(auth.RequireTenant, auth.RequireManager).Handle("/api/insights", observability)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireTenant, auth.RequireManager, slowUpload)
			r.Handle("/api/media", media)
			r.Handle("/api/media/*", media)
		})

		// Lo del cliente en toda la ruta: no lleva negocio.
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer), auth.RefuseGuests)
			r.Handle("/api/me/orders", proxy(g.cfg.OrdersURL))
			r.Handle("/api/me/ratings", proxy(g.cfg.OrdersURL))
			r.Handle("/api/me/coupons", proxy(g.cfg.OrdersURL))
			r.Handle("/api/me/cards/*", proxy(g.cfg.OrdersURL))
			r.Handle("/api/me/reservations", proxy(g.cfg.ReservationsURL))
			r.Handle("/api/me/loyalty", proxy(g.cfg.LoyaltyURL))
			r.Handle("/api/me/loyalty/code", proxy(g.cfg.LoyaltyURL))
			r.Handle("/api/me/journey", tenantAuth)
		})

		// Se califica tras un pedido o una reserva: basta con uno de los dos módulos.
		r.With(auth.RequireTenant).Handle("/api/orders/mine/ratings",
			g.module("orders", "reservations")(auth.RefuseGuests(g.customerGate(proxy(g.cfg.OrdersURL)))))

		// El QR del cliente dice quién es. Sirve para recibirlo aunque el negocio no dé premios;
		// sumar estrellas sí es de ese módulo.
		r.With(auth.RequireTenant, auth.RequireStaff).Get("/api/loyalty/codes/{code}",
			g.module("loyalty", "orders", "reservations")(proxy(g.cfg.LoyaltyURL)).ServeHTTP)
		// Un cupón necesita la promoción que lo define y un pedido donde descontarlo.
		coupons := g.module("promos")(g.module("orders")(auth.RefuseGuests(g.customerGate(proxy(g.cfg.OrdersURL)))))
		r.With(auth.RequireTenant).Handle("/api/orders/coupons", coupons)
		r.With(auth.RequireTenant).Handle("/api/orders/coupons/*", coupons)

		for _, m := range []struct{ path, key, url string }{
			{"/api/catalog", "catalog", g.cfg.CatalogURL},
			{"/api/promos", "promos", g.cfg.PromosURL},
			{"/api/reservations", "reservations", g.cfg.ReservationsURL},
			{"/api/orders", "orders", g.cfg.OrdersURL},
			{"/api/loyalty", "loyalty", g.cfg.LoyaltyURL},
		} {
			h := g.module(m.key)(g.customerGate(guestGate(m.key, proxy(m.url))))
			r.With(auth.RequireTenant).Handle(m.path, h)
			r.With(auth.RequireTenant).Handle(m.path+"/*", h)
		}
	})
}

func (g *Gateway) cors() func(http.Handler) http.Handler {
	var re *regexp.Regexp
	if g.cfg.AllowOriginRegex != "" {
		re = regexp.MustCompile(g.cfg.AllowOriginRegex)
	}
	return cors.Handler(cors.Options{
		AllowOriginFunc: func(_ *http.Request, origin string) bool {
			return slices.Contains(g.cfg.AllowOrigins, origin) || (re != nil && re.MatchString(origin)) || g.ownDomain(origin)
		},
		AllowedMethods: []string{"GET", "POST", "PUT", "DELETE"},
		AllowedHeaders: []string{"Authorization", "Content-Type", httpx.TenantHeader, httpx.TraceHeader},
		ExposedHeaders: []string{httpx.TraceHeader},
		MaxAge:         600,
	})
}

// ownDomain acepta los dominios propios de los negocios activos, solo por https.
func (g *Gateway) ownDomain(origin string) bool {
	host, ok := strings.CutPrefix(origin, "https://")
	return ok && (*g.domains.Load())[strings.TrimPrefix(host, "www.")]
}

func (g *Gateway) refreshDomains() {
	client := &http.Client{Timeout: 3 * time.Second}
	load := func() {
		res, err := client.Get(g.cfg.TenantAuthURL + "/internal/domains")
		if err != nil {
			return // conserva la última lista conocida
		}
		defer res.Body.Close()
		var list []string
		if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&list) != nil {
			return
		}
		set := make(map[string]bool, len(list))
		for _, d := range list {
			set[d] = true
		}
		g.domains.Store(&set)
	}
	load()
	t := time.NewTicker(15 * time.Second)
	defer t.Stop()
	for {
		select {
		case <-g.ctx.Done():
			return
		case <-t.C:
			load()
		}
	}
}

func proxy(target string) http.Handler {
	u, err := url.Parse(target)
	if err != nil {
		panic(err)
	}
	return &httputil.ReverseProxy{
		Rewrite: func(p *httputil.ProxyRequest) {
			p.SetURL(u)
			p.SetXForwarded()
		},
		ModifyResponse: func(res *http.Response) error {
			// El gateway ya puso la traza; sin esto el encabezado saldría dos veces.
			res.Header.Del(httpx.TraceHeader)
			return nil
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if errors.Is(err, context.Canceled) {
				return
			}
			slog.WarnContext(r.Context(), "el servicio no responde", "target", u.Host, "error", err.Error())
			httpx.WriteError(w, r, httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "Este servicio no está disponible en este momento."))
		},
	}
}

func checkTenantHeader(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if id := r.Header.Get(httpx.TenantHeader); id != "" && !httpx.ValidTenantID(id) {
			httpx.WriteError(w, r, httpx.NewError(http.StatusBadRequest, "tenant_invalid", "El encabezado X-Tenant-ID no es válido."))
			return
		}
		next.ServeHTTP(w, r)
	})
}

// telemetryTenant toma el negocio de ?tenant= porque sendBeacon no permite
// encabezados. Los identificadores que no existen se registran sin negocio.
func (g *Gateway) telemetryTenant(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("tenant")
		r.Header.Del(httpx.TenantHeader)
		if httpx.ValidTenantID(id) {
			if _, err := g.access.get(r.Context(), id); err == nil {
				r.Header.Set(httpx.TenantHeader, id)
				logging.FromContext(r.Context()).TenantID = id
			}
		}
		next.ServeHTTP(w, r)
	})
}

// activeAccount corta de inmediato el acceso a un negocio suspendido o dado de
// baja, aunque el token todavía no haya vencido. Su administrador puede consultar,
// pero no cambiar nada.
func (g *Gateway) activeAccount(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c := auth.From(r.Context())
		id := c.TenantID
		if c.Role == auth.Customer {
			id = r.Header.Get(httpx.TenantHeader) // su sesión vale en toda la ruta
		}
		if c.Role != auth.Superadmin && id != "" {
			info, err := g.access.get(r.Context(), id)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if info.Status != "active" && c.Role == auth.TenantAdmin {
				if r.Method != http.MethodGet && r.Method != http.MethodHead {
					httpx.WriteError(w, r, httpx.NewError(http.StatusForbidden, "tenant_read_only", "Tu negocio no está activo. Puedes consultar, pero no hacer cambios."))
					return
				}
			} else if info.Status != "active" {
				httpx.WriteError(w, r, httpx.NewError(http.StatusForbidden, "tenant_unavailable", "Este negocio no está disponible por ahora."))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

// module exige que el negocio tenga el módulo activado. El superAdmin puede
// prepararlo antes de activarlo.
func (g *Gateway) module(anyOf ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if auth.From(r.Context()).Role != auth.Superadmin {
				info, err := g.access.get(r.Context(), auth.Tenant(r))
				if err != nil {
					httpx.WriteError(w, r, err)
					return
				}
				if !slices.ContainsFunc(anyOf, func(key string) bool { return slices.Contains(info.Modules, key) }) {
					httpx.WriteError(w, r, httpx.NewError(http.StatusForbidden, "module_disabled", "Este negocio no tiene activado el módulo."))
					return
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

// ---- Estado de cada negocio ---------------------------------------------------

type accessInfo struct {
	Status  string   `json:"status"`
	Modules []string `json:"modules"`
}

type accessEntry struct {
	info    accessInfo
	err     error
	expires time.Time
}

const accessTTL = 5 * time.Second

type accessCache struct {
	url     string
	client  *http.Client
	mu      sync.Mutex
	entries map[string]accessEntry
}

func newAccessCache(url string) *accessCache {
	return &accessCache{url: url, client: &http.Client{Timeout: 3 * time.Second}, entries: map[string]accessEntry{}}
}

func (c *accessCache) get(ctx context.Context, id string) (accessInfo, error) {
	c.mu.Lock()
	e, ok := c.entries[id]
	c.mu.Unlock()
	if ok && time.Now().Before(e.expires) {
		return e.info, e.err
	}
	info, err := c.fetch(ctx, id)
	var he *httpx.Error
	if err != nil && (!errors.As(err, &he) || he.Status != http.StatusNotFound) {
		// tenant-auth-service no responde: sirve el último estado conocido.
		if ok && e.err == nil {
			return e.info, nil
		}
		return info, err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) > 10_000 { // identificadores inventados no deben llenar la memoria
		clear(c.entries)
	}
	c.entries[id] = accessEntry{info, err, time.Now().Add(accessTTL)}
	return info, err
}

func (c *accessCache) fetch(ctx context.Context, id string) (info accessInfo, err error) {
	unavailable := httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "No se pudo comprobar el estado del negocio.")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.url+"/internal/tenants/"+url.PathEscape(id)+"/access", nil)
	if err != nil {
		return info, err
	}
	req.Header.Set(httpx.TraceHeader, logging.FromContext(ctx).TraceID)
	req.Header.Set(httpx.TenantHeader, id)
	res, err := c.client.Do(req)
	if err != nil {
		return info, unavailable
	}
	defer res.Body.Close()
	switch res.StatusCode {
	case http.StatusOK:
		return info, json.NewDecoder(res.Body).Decode(&info)
	case http.StatusNotFound:
		return info, httpx.NotFound("No existe ese negocio.")
	}
	return info, unavailable
}

// ---- Clientes bloqueados --------------------------------------------------------

// guestGate deja al invitado de una mesa mirar y pedir. Reservar y juntar premios son de
// quien tiene cuenta.
func guestGate(module string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		reads := module != "loyalty" && (r.Method == http.MethodGet || r.Method == http.MethodHead)
		if auth.From(r.Context()).Guest && module != "orders" && !reads {
			httpx.WriteError(w, r, auth.NeedsAccount())
			return
		}
		next.ServeHTTP(w, r)
	})
}

// customerGate revisa cada pedido, reserva o canje de un cliente: anota la visita
// en el negocio y no lo deja pasar si el negocio lo bloqueó. Mirar sigue abierto.
func (g *Gateway) customerGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c := auth.From(r.Context()); c.Role == auth.Customer && !c.Guest && r.Method != http.MethodGet && r.Method != http.MethodHead {
			blocked, err := g.visits.blocked(r.Context(), auth.Tenant(r), c.Subject)
			if err != nil {
				httpx.WriteError(w, r, err)
				return
			}
			if blocked {
				httpx.WriteError(w, r, httpx.NewError(http.StatusForbidden, "customer_blocked", "Este negocio no recibe pedidos ni reservas de tu cuenta. Comunícate con ellos."))
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

type visitEntry struct {
	blocked bool
	expires time.Time
}

type visitCache struct {
	url     string
	client  *http.Client
	mu      sync.Mutex
	entries map[string]visitEntry
}

func newVisitCache(url string) *visitCache {
	return &visitCache{url: url, client: &http.Client{Timeout: 3 * time.Second}, entries: map[string]visitEntry{}}
}

func (c *visitCache) blocked(ctx context.Context, tenantID, customerID string) (bool, error) {
	key := tenantID + "/" + customerID
	c.mu.Lock()
	e, ok := c.entries[key]
	c.mu.Unlock()
	if ok && time.Now().Before(e.expires) {
		return e.blocked, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		c.url+"/internal/tenants/"+url.PathEscape(tenantID)+"/customers/"+url.PathEscape(customerID)+"/visit", nil)
	if err != nil {
		return false, err
	}
	req.Header.Set(httpx.TraceHeader, logging.FromContext(ctx).TraceID)
	req.Header.Set(httpx.TenantHeader, tenantID)
	unavailable := httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "No pudimos revisar tu cuenta. Intenta de nuevo.")
	res, err := c.client.Do(req)
	if err != nil {
		return false, unavailable
	}
	defer res.Body.Close()
	var out struct {
		Blocked bool `json:"blocked"`
	}
	switch {
	case res.StatusCode == http.StatusNotFound:
		return false, httpx.NewError(http.StatusUnauthorized, "unauthorized", "Esta cuenta ya no existe.")
	case res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&out) != nil:
		return false, unavailable
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.entries) > 10_000 {
		clear(c.entries)
	}
	c.entries[key] = visitEntry{out.Blocked, time.Now().Add(accessTTL)}
	return out.Blocked, nil
}

// slowUpload da más tiempo a las fotos y los modelos 3D enviados con datos móviles.
func slowUpload(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(3 * time.Minute))
		}
		next.ServeHTTP(w, r)
	})
}

// ---- Límite de uso -------------------------------------------------------------

// clientIP devuelve la IP de la conexión. Si viene de un proxy propio, usa la
// última de X-Forwarded-For que no sea nuestra: las anteriores las pudo escribir
// cualquiera.
func (g *Gateway) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	trusted := func(s string) bool {
		ip, err := netip.ParseAddr(s)
		return err == nil && slices.ContainsFunc(g.cfg.TrustedProxies, func(p netip.Prefix) bool { return p.Contains(ip.Unmap()) })
	}
	if !trusted(host) {
		return host
	}
	chain := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(chain) - 1; i >= 0; i-- {
		if ip := strings.TrimSpace(chain[i]); ip != "" && !trusted(ip) {
			return ip
		}
	}
	return host
}

type visitor struct {
	limiter *rate.Limiter
	seen    time.Time
}

// limit cuenta por IP del cliente. Los archivos públicos no cuentan: una carta
// con fotos gastaría el límite de todos los que comparten el wifi del local.
func (g *Gateway) limit(perMinute int) func(http.Handler) http.Handler {
	var mu sync.Mutex
	visitors := map[string]*visitor{}
	go func() {
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for {
			select {
			case <-g.ctx.Done():
				return
			case <-t.C:
				mu.Lock()
				for ip, v := range visitors {
					if time.Since(v.seen) > 3*time.Minute {
						delete(visitors, ip)
					}
				}
				mu.Unlock()
			}
		}
	}()
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if strings.HasPrefix(r.URL.Path, httpx.MediaPath) {
				next.ServeHTTP(w, r)
				return
			}
			ip := g.clientIP(r)
			mu.Lock()
			v := visitors[ip]
			if v == nil {
				v = &visitor{limiter: rate.NewLimiter(rate.Limit(float64(perMinute)/60), perMinute)}
				visitors[ip] = v
			}
			v.seen = time.Now()
			ok := v.limiter.Allow()
			mu.Unlock()
			if !ok {
				w.Header().Set("Retry-After", "10")
				httpx.WriteError(w, r, httpx.NewError(http.StatusTooManyRequests, "rate_limited", "Demasiadas peticiones. Intenta de nuevo en unos segundos."))
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
