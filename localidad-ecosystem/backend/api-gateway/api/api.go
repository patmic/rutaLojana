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
	TenantAuthURL, CatalogURL, PromosURL, ReservationsURL, OrdersURL, ObservabilityURL string
	AllowOrigins                                                                       []string
	AllowOriginRegex                                                                   string
	RatePerMinute, LoginPerMinute                                                      int
}

type Gateway struct {
	ctx     context.Context
	tokens  *auth.Tokens
	cfg     Config
	access  *accessCache
	domains atomic.Pointer[map[string]bool]
}

func New(ctx context.Context, t *auth.Tokens, c Config) *Gateway {
	g := &Gateway{ctx: ctx, tokens: t, cfg: c, access: newAccessCache(c.TenantAuthURL)}
	g.domains.Store(&map[string]bool{})
	go g.refreshDomains()
	return g
}

func (g *Gateway) Routes(r chi.Router) {
	r.Use(g.cors(), limit(g.ctx, g.cfg.RatePerMinute), checkTenantHeader)

	tenantAuth := proxy(g.cfg.TenantAuthURL)
	observability := proxy(g.cfg.ObservabilityURL)

	// Handle y no Method: la consulta previa de CORS llega con OPTIONS y debe
	// pasar por el middleware. Cada servicio rechaza los métodos que no usa.
	r.Handle("/api/public/*", tenantAuth)
	r.Handle("/api/auth/visitor", tenantAuth)
	r.With(limit(g.ctx, g.cfg.LoginPerMinute)).Handle("/api/auth/login", tenantAuth)
	r.With(limit(g.ctx, 3*g.cfg.LoginPerMinute)).Handle("/api/auth/demo", tenantAuth)
	// Más holgado: los clientes de un local comparten la IP de su wifi, y cada
	// código ya admite solo cinco intentos.
	r.With(limit(g.ctx, 3*g.cfg.LoginPerMinute)).Handle("/api/auth/customer/*", tenantAuth)
	r.With(g.telemetryTenant).Handle("/api/telemetry", observability)

	r.Group(func(r chi.Router) {
		r.Use(g.tokens.Authenticate, g.activeAccount)
		r.Handle("/api/templates", tenantAuth)
		r.Handle("/api/tenants", tenantAuth)
		r.Handle("/api/tenants/*", tenantAuth)
		r.With(auth.RequireRole(auth.Superadmin)).Handle("/api/monitoring/*", observability)

		for _, m := range []struct{ path, key, url string }{
			{"/api/catalog", "catalog", g.cfg.CatalogURL},
			{"/api/promos", "promos", g.cfg.PromosURL},
			{"/api/reservations", "reservations", g.cfg.ReservationsURL},
			{"/api/orders", "orders", g.cfg.OrdersURL},
		} {
			h := g.module(m.key)(proxy(m.url))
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
		if c.Role != auth.Superadmin {
			info, err := g.access.get(r.Context(), c.TenantID)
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
func (g *Gateway) module(key string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if auth.From(r.Context()).Role != auth.Superadmin {
				info, err := g.access.get(r.Context(), auth.Tenant(r))
				if err != nil {
					httpx.WriteError(w, r, err)
					return
				}
				if !slices.Contains(info.Modules, key) {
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

// ---- Límite de uso -------------------------------------------------------------

type visitor struct {
	limiter *rate.Limiter
	seen    time.Time
}

// limit cuenta por IP de la conexión. Detrás de otro proxy, todos los clientes
// compartirían la misma: ahí el límite debe aplicarse en ese proxy.
func limit(ctx context.Context, perMinute int) func(http.Handler) http.Handler {
	var mu sync.Mutex
	visitors := map[string]*visitor{}
	go func() {
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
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
			ip, _, err := net.SplitHostPort(r.RemoteAddr)
			if err != nil {
				ip = r.RemoteAddr
			}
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
