// Package api implementa las reservas de cada negocio y sus avisos en vivo.
package api

import (
	"context"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/sse"
)

type API struct {
	db     *db.DB
	tokens *auth.Tokens
	hub    *sse.Hub
}

func New(d *db.DB, t *auth.Tokens, h *sse.Hub) *API { return &API{d, t, h} }

func (a *API) Routes(r chi.Router) {
	// Solo entre servicios: el gateway no publica /internal.
	r.Method("DELETE", "/internal/customers/{customer}", httpx.Handler(a.forgetCustomer))

	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("GET", "/api/me/reservations", httpx.Handler(a.network))
	r.Route("/api/reservations", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.Method("GET", "/availability", httpx.Handler(a.availability))
		r.Method("GET", "/spaces", httpx.Handler(a.spaces))
		r.Method("GET", "/now", httpx.Handler(a.reservedNow))
		floor := auth.RequireJob(auth.Floor, auth.Reception)
		r.With(floor).Get("/stream", a.stream)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer))
			r.Method("GET", "/mine", httpx.Handler(a.mine))
			r.Method("POST", "/mine/{id}/cancel", httpx.Handler(a.cancelMine))
		})
		r.With(auth.RequireRole(auth.Customer, auth.TenantStaff, auth.TenantAdmin, auth.Superadmin), floor).Method("POST", "/", httpx.Handler(a.create))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireStaff, floor)
			r.Method("GET", "/", httpx.Handler(a.list))
			r.Method("PUT", "/{id}/status", httpx.Handler(a.setStatus))
			r.Method("PUT", "/{id}/table", httpx.Handler(a.assignTable))
			r.Method("POST", "/walk-in", httpx.Handler(a.walkIn))
		})
		// Quien despacha elige la mesa de un pedido: ve las mesas, no quién las reservó.
		r.With(auth.RequireStaff, auth.RequireJob(auth.Floor, auth.Reception, auth.Dispatch)).Method("GET", "/areas", httpx.Handler(a.listAreas))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("POST", "/areas", httpx.Handler(a.createArea))
			r.Method("PUT", "/areas/{id}", httpx.Handler(a.updateArea))
			r.Method("DELETE", "/areas/{id}", httpx.Handler(a.deleteArea))
			r.Method("POST", "/tables", httpx.Handler(a.createTable))
			r.Method("PUT", "/tables/{id}", httpx.Handler(a.updateTable))
			r.Method("DELETE", "/tables/{id}", httpx.Handler(a.deleteTable))
			r.Method("GET", "/settings", httpx.Handler(a.getSettings))
			r.Method("PUT", "/settings", httpx.Handler(a.putSettings))
		})
	})
}

type Reservation struct {
	ID            string    `json:"reservation_id" db:"reservation_id"`
	CustomerName  string    `json:"customer_name" db:"customer_name"`
	CustomerPhone string    `json:"customer_phone" db:"customer_phone"`
	CustomerEmail *string   `json:"customer_email" db:"customer_email"`
	PartySize     int       `json:"party_size" db:"party_size"`
	ReservedFor   time.Time `json:"reserved_for" db:"reserved_for"`
	Status        string    `json:"status" db:"status"`
	Notes         string    `json:"notes" db:"notes"`
	CreatedAt     time.Time `json:"created_at" db:"created_at"`

	TableID    *string    `json:"table_id" db:"table_id"`
	TableLabel *string    `json:"table_label" db:"table_label"`
	EndsAt     *time.Time `json:"ends_at" db:"ends_at"`

	// null es el local principal. El nombre queda como era al reservar.
	LocationID   *string `json:"location_id" db:"location_id"`
	LocationName string  `json:"location_name" db:"location_name"`
}

const cols = `reservation_id::text, customer_name, coalesce(customer_phone, '') AS customer_phone, customer_email, party_size, reserved_for, status, notes, created_at,
	table_id::text, (SELECT label FROM reservations.tables t WHERE t.table_id = reservations.table_id) AS table_label, ends_at,
	location_id::text, location_name`
const settingsCols = `capacity_per_slot, max_party_size, slot_minutes, timezone, opening_hours, min_notice_minutes, max_days_ahead`

var phoneRe = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)

func (a *API) scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	return db.Scope{TenantID: auth.Tenant(r), Actor: c.Subject, Places: c.Places}
}

func loadSettings(ctx context.Context, tx pgx.Tx) (Settings, error) {
	s, err := db.One[Settings](ctx, tx, `SELECT `+settingsCols+` FROM reservations.settings`)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultSettings, nil
	}
	return s, err
}

type slot struct {
	StartsAt    time.Time `json:"starts_at"`
	EndsAt      time.Time `json:"ends_at"`
	Available   int       `json:"available"`
	TakenTables []string  `json:"taken_tables"`
}

type takenTable struct {
	TableID     string    `db:"table_id"`
	ReservedFor time.Time `db:"reserved_for"`
	EndsAt      time.Time `db:"ends_at"`
}

type usage struct {
	ReservedFor time.Time `db:"reserved_for"`
	Seats       int       `db:"seats"`
}

// place lee un local de la dirección. Sin valor es el principal.
func place(r *http.Request) *string {
	if v := r.URL.Query().Get("location"); v != "" {
		return &v
	}
	return nil
}

func (a *API) availability(w http.ResponseWriter, r *http.Request) error {
	date, err := time.Parse(time.DateOnly, r.URL.Query().Get("date"))
	if err != nil {
		return httpx.NewError(http.StatusBadRequest, "bad_request", "La fecha debe tener el formato AAAA-MM-DD.")
	}
	out := struct {
		Date         string `json:"date"`
		Timezone     string `json:"timezone"`
		MaxPartySize int    `json:"max_party_size"`
		MaxDaysAhead int    `json:"max_days_ahead"`
		MinNotice    int    `json:"min_notice_minutes"`
		Slots        []slot `json:"slots"`
	}{Date: date.Format(time.DateOnly), Slots: []slot{}}
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		s, err := loadSettings(r.Context(), tx)
		if err != nil {
			return err
		}
		out.Timezone, out.MaxPartySize = s.Timezone, s.MaxPartySize
		out.MaxDaysAhead, out.MinNotice = s.MaxDaysAhead, s.MinNoticeMinutes
		slots, err := s.slots(date.Date())
		if err != nil || len(slots) == 0 {
			return err
		}
		used, err := db.List[usage](r.Context(), tx, `SELECT reserved_for, sum(party_size)::int AS seats
			FROM reservations.reservations WHERE reserved_for BETWEEN $1 AND $2 AND location_id IS NOT DISTINCT FROM $3::uuid
			AND status IN ('pending', 'confirmed', 'seated') GROUP BY reserved_for`, slots[0], slots[len(slots)-1], place(r))
		if err != nil {
			return err
		}
		taken, err := db.List[takenTable](r.Context(), tx, `SELECT table_id::text, reserved_for, ends_at FROM reservations.reservations
			WHERE table_id IS NOT NULL AND status IN ('pending', 'confirmed', 'seated')
			AND tstzrange(reserved_for, ends_at) && tstzrange($1, $2)`, slots[0], slots[len(slots)-1].Add(s.step()))
		if err != nil {
			return err
		}
		from, until := s.window(auth.From(r.Context()).Role)
		seats := map[int64]int{}
		for _, u := range used {
			seats[u.ReservedFor.Unix()] = u.Seats
		}
		for _, t := range slots {
			if t.Before(from) || t.After(until) {
				continue
			}
			end, busy := t.Add(s.step()), []string{}
			for _, x := range taken {
				if x.ReservedFor.Before(end) && x.EndsAt.After(t) {
					busy = append(busy, x.TableID)
				}
			}
			out.Slots = append(out.Slots, slot{t, end, max(0, s.CapacityPerSlot-seats[t.Unix()]), busy})
		}
		return nil
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

type createInput struct {
	ReservedFor   time.Time `json:"reserved_for"`
	PartySize     int       `json:"party_size"`
	Notes         string    `json:"notes"`
	CustomerName  string    `json:"customer_name"`
	CustomerPhone string    `json:"customer_phone"`
	TableID       *string   `json:"table_id"`
	LocationID    *string   `json:"location_id"`
}

func (a *API) create(w http.ResponseWriter, r *http.Request) error {
	var in createInput
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	claims := auth.From(r.Context())
	var customerID, email *string
	status := "confirmed"
	if claims.Role == auth.Customer {
		// Los datos de contacto salen de la cuenta, nunca del formulario.
		in.CustomerName, in.CustomerPhone = claims.Name, claims.Phone
		customerID, email, status = &claims.Subject, &claims.Email, "pending"
	}
	in.CustomerName = strings.TrimSpace(in.CustomerName)
	if in.CustomerName == "" || !phoneRe.MatchString(in.CustomerPhone) {
		return httpx.Invalid("Hacen falta el nombre y un celular con código de país, por ejemplo +593991234567.")
	}
	if len(in.Notes) > 500 {
		return httpx.Invalid("Las notas admiten hasta 500 caracteres.")
	}
	if !in.ReservedFor.After(time.Now()) {
		return httpx.Invalid("Elige un turno futuro.")
	}
	var out Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		// Una reserva a la vez por negocio: dos clientes no pueden tomar el último cupo.
		if _, err := tx.Exec(r.Context(), `SELECT pg_advisory_xact_lock(hashtextextended('reservations:' || $1::text, 0))`, auth.Tenant(r)); err != nil {
			return err
		}
		s, err := loadSettings(r.Context(), tx)
		if err != nil {
			return err
		}
		if in.PartySize < 1 || in.PartySize > s.MaxPartySize {
			return httpx.Invalid("El número de personas no está permitido.")
		}
		if from, until := s.window(claims.Role); in.ReservedFor.Before(from) || in.ReservedFor.After(until) {
			return httpx.NewError(http.StatusConflict, "too_soon", "Ese turno ya no se puede reservar. Elige otro.")
		}
		ok, err := s.isSlot(in.ReservedFor)
		if err != nil {
			return err
		}
		if !ok {
			return httpx.Invalid("Ese turno no existe en el horario del negocio.")
		}
		var seats int
		if err := tx.QueryRow(r.Context(), `SELECT coalesce(sum(party_size), 0)::int FROM reservations.reservations
			WHERE reserved_for = $1 AND location_id IS NOT DISTINCT FROM $2::uuid
			AND status IN ('pending', 'confirmed', 'seated')`, in.ReservedFor, in.LocationID).Scan(&seats); err != nil {
			return err
		}
		if seats+in.PartySize > s.CapacityPerSlot {
			return httpx.NewError(http.StatusConflict, "slot_full", "Ya no quedan cupos suficientes en ese turno.")
		}
		ends := in.ReservedFor.Add(s.step())
		if in.TableID != nil {
			if err := tableFree(r.Context(), tx, *in.TableID, in.LocationID, in.PartySize, in.ReservedFor, ends); err != nil {
				return err
			}
		}
		out, err = db.One[Reservation](r.Context(), tx, `INSERT INTO reservations.reservations
			(tenant_id, customer_id, customer_name, customer_phone, customer_email, party_size, reserved_for, status, notes, table_id, ends_at, location_id)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING `+cols,
			auth.Tenant(r), customerID, in.CustomerName, in.CustomerPhone, email, in.PartySize, in.ReservedFor, status, in.Notes, in.TableID, ends, in.LocationID)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusCreated, out)
	return nil
}

func (a *API) query(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	var out []Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[Reservation](r.Context(), tx, sql, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

// list devuelve desde hoy en adelante, o el historial con ?past=true. Con ?customer=,
// solo las próximas de esa persona: es lo que se ve al leer su QR en la puerta.
func (a *API) list(w http.ResponseWriter, r *http.Request) error {
	if who := r.URL.Query().Get("customer"); who != "" {
		return a.query(w, r, `SELECT `+cols+` FROM reservations.reservations
			WHERE customer_id = $1 AND status IN ('pending', 'confirmed', 'seated')
			AND reserved_for >= now() - interval '12 hours' ORDER BY reserved_for LIMIT 10`, who)
	}
	if r.URL.Query().Get("past") == "true" {
		return a.query(w, r, `SELECT `+cols+` FROM reservations.reservations
			WHERE reserved_for < now() - interval '12 hours' ORDER BY reserved_for DESC LIMIT 200`)
	}
	return a.query(w, r, `SELECT `+cols+` FROM reservations.reservations
		WHERE reserved_for >= now() - interval '12 hours' ORDER BY reserved_for LIMIT 500`)
}

func (a *API) mine(w http.ResponseWriter, r *http.Request) error {
	return a.query(w, r, `SELECT `+cols+` FROM reservations.reservations
		WHERE customer_id = $1 ORDER BY reserved_for DESC LIMIT 50`, auth.From(r.Context()).Subject)
}

func (a *API) update(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	var out Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Reservation](r.Context(), tx, sql+` RETURNING `+cols, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) cancelMine(w http.ResponseWriter, r *http.Request) error {
	return a.update(w, r, `UPDATE reservations.reservations SET status = 'cancelled'
		WHERE reservation_id = $1 AND customer_id = $2 AND status IN ('pending', 'confirmed') AND reserved_for > now()`,
		chi.URLParam(r, "id"), auth.From(r.Context()).Subject)
}

func (a *API) setStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status string `json:"status"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.update(w, r, `UPDATE reservations.reservations SET status = $2 WHERE reservation_id = $1`, chi.URLParam(r, "id"), in.Status)
}

func (a *API) getSettings(w http.ResponseWriter, r *http.Request) error {
	var out Settings
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = loadSettings(r.Context(), tx)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) putSettings(w http.ResponseWriter, r *http.Request) error {
	var in, out Settings
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if _, err := in.location(); err != nil {
		return err
	}
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Settings](r.Context(), tx, `INSERT INTO reservations.settings
			(tenant_id, capacity_per_slot, max_party_size, slot_minutes, timezone, opening_hours, min_notice_minutes, max_days_ahead)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			ON CONFLICT (tenant_id) DO UPDATE SET capacity_per_slot = excluded.capacity_per_slot,
				max_party_size = excluded.max_party_size, slot_minutes = excluded.slot_minutes,
				timezone = excluded.timezone, opening_hours = excluded.opening_hours,
				min_notice_minutes = excluded.min_notice_minutes, max_days_ahead = excluded.max_days_ahead
			RETURNING `+settingsCols, auth.Tenant(r), in.CapacityPerSlot, in.MaxPartySize, in.SlotMinutes, in.Timezone, in.OpeningHours, in.MinNoticeMinutes, in.MaxDaysAhead)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

// stream avisa que algo cambió; el cliente vuelve a pedir lo que puede ver.
func (a *API) stream(w http.ResponseWriter, r *http.Request) {
	ch, cancel := a.hub.Subscribe(auth.Tenant(r))
	defer cancel()
	sse.Stream(w, r, auth.From(r.Context()).ExpiresAt.Time, ch)
}
