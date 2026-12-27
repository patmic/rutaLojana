package api

import (
	"context"
	"encoding/json"
	"math"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

type routeStop struct {
	TenantID string       `json:"tenant_id"`
	Meters   int          `json:"meters"`
	Path     [][2]float64 `json:"path"`
}

type route struct {
	ID    string      `json:"route_id" db:"route_id"`
	Name  string      `json:"name" db:"name"`
	Stops []routeStop `json:"stops" db:"stops"`
}

const (
	maxRoutes     = 12
	maxStops      = 60
	maxPathPoints = 2000
)

var routeIDRe = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$`)

// routesOf lista las rutas con sus paradas activas, en el orden en que se caminan.
func routesOf(ctx context.Context, tx pgx.Tx) ([]route, error) {
	return db.List[route](ctx, tx, `SELECT r.route_id, r.name,
		(SELECT coalesce(jsonb_agg(jsonb_build_object('tenant_id', s.tenant_id, 'meters', s.meters, 'path', s.path) ORDER BY s.position), '[]')
		   FROM tenancy.route_stops s JOIN tenancy.tenants t USING (tenant_id)
		  WHERE s.route_id = r.route_id AND t.status = 'active') AS stops
		FROM tenancy.routes r ORDER BY r.position, r.name`)
}

func (a *API) publicRoutes(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, routesOf)
}

func validateRoutes(routes []route) error {
	if len(routes) > maxRoutes {
		return httpx.Invalid("Son demasiadas rutas.")
	}
	seen := map[string]bool{}
	for i := range routes {
		rt := &routes[i]
		rt.Name = strings.TrimSpace(rt.Name)
		if !routeIDRe.MatchString(rt.ID) || rt.Name == "" || len(rt.Name) > 40 || len(rt.Stops) > maxStops {
			return httpx.Invalid("Cada ruta necesita un identificador, un nombre corto y hasta 60 paradas.")
		}
		for j := range rt.Stops {
			s := &rt.Stops[j]
			if seen[s.TenantID] {
				return httpx.Invalid("Un negocio no puede estar dos veces en las rutas: " + s.TenantID + ".")
			}
			seen[s.TenantID] = true
			if s.Path == nil {
				s.Path = [][2]float64{}
			}
			if s.Meters < 0 || len(s.Path) > maxPathPoints {
				return httpx.Invalid("El camino hasta " + s.TenantID + " no es válido.")
			}
			for _, p := range s.Path {
				if math.Abs(p[0]) > 180 || math.Abs(p[1]) > 90 {
					return httpx.Invalid("El camino hasta " + s.TenantID + " tiene un punto fuera del mapa.")
				}
			}
		}
	}
	return nil
}

// setRoutes cambia todas las rutas de una vez: mover un negocio de una a otra
// nunca deja a medias el mapa que ven los clientes.
func (a *API) setRoutes(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Routes []route `json:"routes"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := validateRoutes(in.Routes); err != nil {
		return err
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]route, error) {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('tenancy:routes', 0))`); err != nil {
			return nil, err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM tenancy.routes`); err != nil {
			return nil, err
		}
		for i, rt := range in.Routes {
			if _, err := tx.Exec(ctx, `INSERT INTO tenancy.routes (route_id, name, position) VALUES ($1, $2, $3)`, rt.ID, rt.Name, i); err != nil {
				return nil, err
			}
			for j, s := range rt.Stops {
				path, err := json.Marshal(s.Path)
				if err != nil {
					return nil, err
				}
				tag, err := tx.Exec(ctx, `INSERT INTO tenancy.route_stops (tenant_id, route_id, position, path, meters)
					SELECT tenant_id, $2, $3, $4::jsonb, $5 FROM tenancy.tenants WHERE tenant_id = $1`, s.TenantID, rt.ID, j+1, string(path), s.Meters)
				if err != nil {
					return nil, err
				}
				if tag.RowsAffected() == 0 {
					return nil, httpx.Invalid("No existe el negocio " + s.TenantID + ".")
				}
			}
		}
		return routesOf(ctx, tx)
	})
}

func (a *API) mountRoutes(r chi.Router) {
	r.With(auth.RequireRole(auth.Superadmin)).Method("PUT", "/api/routes", httpx.Handler(a.setRoutes))
}
