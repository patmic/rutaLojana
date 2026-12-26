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
	r.Route("/api/reservations", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.Method("GET", "/availability", httpx.Handler(a.availability))
		r.Get("/stream", a.stream)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer))
			r.Method("GET", "/mine", httpx.Handler(a.mine))
			r.Method("POST", "/mine/{id}/cancel", httpx.Handler(a.cancelMine))
		})
		r.With(auth.RequireRole(auth.Customer, auth.TenantAdmin, auth.Superadmin)).Method("POST", "/", httpx.Handler(a.create))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("GET", "/", httpx.Handler(a.list))
			r.Method("PUT", "/{id}/status", httpx.Handler(a.setStatus))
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
}

const cols = `reservation_id::text, customer_name, customer_phone, customer_email, party_size, reserved_for, status, notes, created_at`
const settingsCols = `capacity_per_slot, max_party_size, slot_minutes, min_notice_minutes, timezone, opening_hours`

var phoneRe = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)

func (a *API) scope(r *http.Request) db.Scope {
	return db.Scope{TenantID: auth.Tenant(r), Actor: auth.From(r.Context()).Subject}
}

func loadSettings(ctx context.Context, tx pgx.Tx) (Settings, error) {
	s, err := db.One[Settings](ctx, tx, `SELECT `+settingsCols+` FROM reservations.settings`)
	if errors.Is(err, pgx.ErrNoRows) {
		return defaultSettings, nil
	}
	return s, err
}

type slot struct {
	StartsAt  time.Time `json:"starts_at"`
	Available int       `json:"available"`
}

type usage struct {
	ReservedFor time.Time `db:"reserved_for"`
	Seats       int       `db:"seats"`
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
		MinNotice    int    `json:"min_notice_minutes"`
		Slots        []slot `json:"slots"`
	}{Date: date.Format(time.DateOnly), Slots: []slot{}}
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		s, err := loadSettings(r.Context(), tx)
		if err != nil {
			return err
		}
		out.Timezone, out.MaxPartySize, out.MinNotice = s.Timezone, s.MaxPartySize, s.MinNoticeMinutes
		slots, err := s.slots(date.Date())
		if err != nil || len(slots) == 0 {
			return err
		}
		used, err := db.List[usage](r.Context(), tx, `SELECT reserved_for, sum(party_size)::int AS seats
			FROM reservations.reservations WHERE reserved_for BETWEEN $1 AND $2
			AND status IN ('pending', 'confirmed', 'seated') GROUP BY reserved_for`, slots[0], slots[len(slots)-1])
		if err != nil {
			return err
		}
		seats := map[int64]int{}
		for _, u := range used {
			seats[u.ReservedFor.Unix()] = u.Seats
		}
		from := s.earliest(time.Now(), !auth.From(r.Context()).CanManage())
		for _, t := range slots {
			if t.After(from) {
				out.Slots = append(out.Slots, slot{t, max(0, s.CapacityPerSlot-seats[t.Unix()])})
			}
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
		if customerID != nil {
			if err := db.RequireNotBlocked(r.Context(), tx, *customerID); err != nil {
				return err
			}
		}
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
		if !in.ReservedFor.After(s.earliest(time.Now(), customerID != nil)) {
			return httpx.NewError(http.StatusConflict, "too_soon", "Este negocio pide reservar con al menos "+s.noticeText()+" de anticipación.")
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
			WHERE reserved_for = $1 AND status IN ('pending', 'confirmed', 'seated')`, in.ReservedFor).Scan(&seats); err != nil {
			return err
		}
		if seats+in.PartySize > s.CapacityPerSlot {
			return httpx.NewError(http.StatusConflict, "slot_full", "Ya no quedan cupos suficientes en ese turno.")
		}
		out, err = db.One[Reservation](r.Context(), tx, `INSERT INTO reservations.reservations
			(tenant_id, customer_id, customer_name, customer_phone, customer_email, party_size, reserved_for, status, notes)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING `+cols,
			auth.Tenant(r), customerID, in.CustomerName, in.CustomerPhone, email, in.PartySize, in.ReservedFor, status, in.Notes)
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

// list devuelve desde hoy en adelante, o el historial con ?past=true.
func (a *API) list(w http.ResponseWriter, r *http.Request) error {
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
	if _, _, err := in.parse(); err != nil {
		return err
	}
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Settings](r.Context(), tx, `INSERT INTO reservations.settings
			(tenant_id, capacity_per_slot, max_party_size, slot_minutes, timezone, opening_hours, min_notice_minutes)
			VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (tenant_id) DO UPDATE SET capacity_per_slot = excluded.capacity_per_slot,
				max_party_size = excluded.max_party_size, slot_minutes = excluded.slot_minutes,
				timezone = excluded.timezone, opening_hours = excluded.opening_hours,
				min_notice_minutes = excluded.min_notice_minutes
			RETURNING `+settingsCols, auth.Tenant(r), in.CapacityPerSlot, in.MaxPartySize, in.SlotMinutes, in.Timezone, in.OpeningHours, in.MinNoticeMinutes)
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
