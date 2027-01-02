package api

import (
	"context"
	"net/http"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// journey es la ruta que el cliente está siguiendo, para continuarla en otro equipo.
type journey struct {
	RouteID   string    `json:"route_id" db:"route_id"`
	Stops     []string  `json:"stops" db:"stops"`
	StopID    string    `json:"stop_id" db:"stop_id"`
	Travel    string    `json:"travel" db:"travel"`
	Active    bool      `json:"active" db:"active"`
	Device    string    `json:"device" db:"device"`
	UpdatedAt time.Time `json:"updated_at" db:"updated_at"`
}

const journeyCols = `route_id, stops, stop_id, travel, active, device, updated_at`

// Pasado este tiempo ya no es la misma salida: no se ofrece continuarla.
const journeyHours = 12

var siteIDRe = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)

func validateJourney(j *journey) error {
	if j.Stops == nil {
		j.Stops = []string{}
	}
	ok := routeIDRe.MatchString(j.RouteID) && siteIDRe.MatchString(j.StopID) &&
		(j.Travel == "foot" || j.Travel == "car") &&
		len(j.Device) > 0 && len(j.Device) <= 64 && len(j.Stops) <= maxStops
	for _, s := range j.Stops {
		ok = ok && siteIDRe.MatchString(s)
	}
	if !ok {
		return httpx.Invalid("No pudimos guardar en qué parada vas.")
	}
	return nil
}

// getJourney responde una lista con una ruta, o vacía si no hay ninguna reciente.
func (a *API) getJourney(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]journey, error) {
		return db.List[journey](ctx, tx, `SELECT `+journeyCols+` FROM tenancy.journeys
			WHERE customer_id = $1 AND updated_at > now() - make_interval(hours => $2)`,
			auth.From(r.Context()).Subject, journeyHours)
	})
}

func (a *API) setJourney(w http.ResponseWriter, r *http.Request) error {
	var in journey
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := validateJourney(&in); err != nil {
		return err
	}
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (journey, error) {
		return db.One[journey](ctx, tx, `INSERT INTO tenancy.journeys
			(customer_id, route_id, stops, stop_id, travel, active, device)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (customer_id) DO UPDATE SET route_id = excluded.route_id, stops = excluded.stops,
				stop_id = excluded.stop_id, travel = excluded.travel, active = excluded.active,
				device = excluded.device, updated_at = clock_timestamp()
			RETURNING `+journeyCols,
			auth.From(r.Context()).Subject, in.RouteID, in.Stops, in.StopID, in.Travel, in.Active, in.Device)
	})
}
