// Package api implementa las reservas de cada negocio y sus avisos en vivo.
package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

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
			r.Method("PUT", "/{id}", httpx.Handler(a.change))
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
	// Cuándo se sentaron de verdad: pueden llegar antes o después de su hora.
	SeatedAt *time.Time `json:"seated_at" db:"seated_at"`

	// null es el local principal. El nombre queda como era al reservar.
	LocationID   *string `json:"location_id" db:"location_id"`
	LocationName string  `json:"location_name" db:"location_name"`
}

const cols = `reservation_id::text, customer_name, coalesce(customer_phone, '') AS customer_phone, customer_email, party_size, reserved_for, status, notes, created_at,
	table_id::text, (SELECT label FROM reservations.tables t WHERE t.table_id = reservations.table_id) AS table_label, ends_at, seated_at,
	location_id::text, location_name`
const settingsCols = `capacity_per_slot, max_party_size, slot_minutes, coalesce(start_every, slot_minutes) AS start_every,
	timezone, opening_hours, min_notice_minutes, max_days_ahead`

var (
	phoneRe = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)
	// En Ecuador: celular de 9 dígitos que empieza en 9, o fijo de 8 que empieza en 2 a 7.
	ecuadorRe = regexp.MustCompile(`^\+593(9[0-9]{8}|[2-7][0-9]{7})$`)
)

func validPhone(phone string) bool {
	return phoneRe.MatchString(phone) && (!strings.HasPrefix(phone, "+593") || ecuadorRe.MatchString(phone))
}

const badPhone = "Revisa el celular: le falta o le sobra un número."

// checkContact revisa los datos escritos en el formulario del negocio.
func checkContact(name, phone string) error {
	if name == "" || !phoneRe.MatchString(phone) {
		return httpx.Invalid("Hacen falta el nombre y un celular con código de país, por ejemplo +593991234567.")
	}
	if !validPhone(phone) {
		return httpx.Invalid(badPhone)
	}
	return nil
}

// lock deja una reserva a la vez por negocio: dos personas no toman el último cupo ni la misma mesa.
func lock(ctx context.Context, tx pgx.Tx, tenant string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('reservations:' || $1::text, 0))`, tenant)
	return err
}

// tableTaken traduce el choque de mesa que impide la base.
func tableTaken(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23P01" {
		return httpx.NewError(http.StatusConflict, "table_taken", "Esa mesa ya se ocupó a esa hora. Elige otra mesa.")
	}
	return err
}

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
	EndsAt      time.Time `db:"ends_at"`
	Seats       int       `db:"seats"`
}

// seatsAt cuenta a quienes se cruzan con el turno, no solo a los que empiezan a su hora.
func seatsAt(used []usage, from, to time.Time) (n int) {
	for _, u := range used {
		if u.ReservedFor.Before(to) && u.EndsAt.After(from) {
			n += u.Seats
		}
	}
	return n
}

// usageBetween trae las reservas del local que pueden cruzarse con ese rato, sin la de except.
func usageBetween(ctx context.Context, tx pgx.Tx, s Settings, from, to time.Time, place, except *string) ([]usage, error) {
	return db.List[usage](ctx, tx, `SELECT reserved_for, coalesce(ends_at, reserved_for + make_interval(mins => $3)) AS ends_at, party_size AS seats
		FROM reservations.reservations WHERE reserved_for > $1::timestamptz - interval '1 day' AND reserved_for < $2
		AND location_id IS NOT DISTINCT FROM $4::uuid AND reservation_id IS DISTINCT FROM $5::uuid
		AND status IN ('pending', 'confirmed', 'seated')`, from, to, s.SlotMinutes, place, except)
}

// capacity comprueba el cupo del turno que empieza en from.
func capacity(ctx context.Context, tx pgx.Tx, s Settings, from time.Time, party int, place, except *string) error {
	used, err := usageBetween(ctx, tx, s, from, from.Add(s.step()), place, except)
	if err != nil {
		return err
	}
	if seatsAt(used, from, from.Add(s.step()))+party > s.CapacityPerSlot {
		return httpx.NewError(http.StatusConflict, "slot_full", "Ya no quedan cupos suficientes en ese turno.")
	}
	return nil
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
		used, err := usageBetween(r.Context(), tx, s, slots[0], slots[len(slots)-1].Add(s.step()), place(r), nil)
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
			out.Slots = append(out.Slots, slot{t, end, max(0, s.CapacityPerSlot-seatsAt(used, t, end)), busy})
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
	// Repetir el envío devuelve la misma reserva.
	RequestKey *string `json:"request_key"`
}

// alreadySent avisa que el primer intento sí se guardó, con otros datos: ese es el que vale.
func alreadySent(r Reservation) error {
	return httpx.NewError(http.StatusConflict, "already_sent", fmt.Sprintf("Ya se había anotado a %s, para %d. Si cambió algo, corrígelo en la lista.", r.CustomerName, r.PartySize))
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
	// Los datos de una cuenta ya se revisaron al crearla.
	if claims.Role != auth.Customer {
		if err := checkContact(in.CustomerName, in.CustomerPhone); err != nil {
			return err
		}
	} else if in.CustomerName == "" || !phoneRe.MatchString(in.CustomerPhone) {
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
		if err := lock(r.Context(), tx, auth.Tenant(r)); err != nil {
			return err
		}
		if in.RequestKey != nil {
			before, err := db.One[Reservation](r.Context(), tx, `SELECT `+cols+` FROM reservations.reservations
				WHERE request_key = $1::uuid AND customer_id IS NOT DISTINCT FROM $2::uuid`, in.RequestKey, customerID)
			if err == nil {
				out = before
				if !before.ReservedFor.Equal(in.ReservedFor) || before.PartySize != in.PartySize || before.CustomerName != in.CustomerName {
					return alreadySent(before)
				}
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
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
		if err := capacity(r.Context(), tx, s, in.ReservedFor, in.PartySize, in.LocationID, nil); err != nil {
			return err
		}
		ends := in.ReservedFor.Add(s.step())
		if in.TableID != nil {
			if err := tableFree(r.Context(), tx, *in.TableID, in.LocationID, in.PartySize, in.ReservedFor, ends, nil); err != nil {
				return err
			}
		}
		out, err = db.One[Reservation](r.Context(), tx, `INSERT INTO reservations.reservations
			(tenant_id, customer_id, customer_name, customer_phone, customer_email, party_size, reserved_for, status, notes, table_id, ends_at, location_id, request_key)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING `+cols,
			auth.Tenant(r), customerID, in.CustomerName, in.CustomerPhone, email, in.PartySize, in.ReservedFor, status, in.Notes, in.TableID, ends, in.LocationID, in.RequestKey)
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
			WHERE reserved_for < now() - interval '12 hours' AND status <> 'waiting' ORDER BY reserved_for DESC LIMIT 200`)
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

func byID(ctx context.Context, tx pgx.Tx, id string) (Reservation, error) {
	return db.One[Reservation](ctx, tx, `SELECT `+cols+` FROM reservations.reservations WHERE reservation_id = $1`, id)
}

// setStatus cambia el estado. Al sentarlos se puede elegir otra mesa.
func (a *API) setStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status  string  `json:"status"`
		TableID *string `json:"table_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	var out Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx, id := r.Context(), chi.URLParam(r, "id")
		if err := lock(ctx, tx, auth.Tenant(r)); err != nil {
			return err
		}
		cur, err := byID(ctx, tx, id)
		if err != nil {
			return err
		}
		table, ends := cur.TableID, cur.EndsAt
		if in.Status == "seated" {
			if in.TableID != nil && (table == nil || *table != *in.TableID) {
				var here bool
				if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reservations.tables WHERE table_id = $1 AND is_active
					AND location_id IS NOT DISTINCT FROM $2::uuid)`, in.TableID, cur.LocationID).Scan(&here); err != nil {
					return err
				}
				if !here {
					return httpx.Invalid("Esa mesa no está disponible en este local.")
				}
				s, err := loadSettings(ctx, tx)
				if err != nil {
					return err
				}
				until, err := stayAt(ctx, tx, *in.TableID, &id, cur.ReservedFor, s.step())
				if err != nil {
					return err
				}
				table, ends = in.TableID, &until
			}
			if table != nil {
				if err := nobodySeated(ctx, tx, *table, &id); err != nil {
					return err
				}
			}
		}
		out, err = db.One[Reservation](ctx, tx, `UPDATE reservations.reservations SET status = $2,
			table_id = CASE WHEN $2 = 'waiting' THEN NULL ELSE $3::uuid END, ends_at = $4,
			seated_at = CASE WHEN $2 IN ('pending', 'confirmed', 'waiting') THEN NULL
				WHEN $2 <> 'seated' OR status IN ('seated', 'completed') THEN seated_at
				ELSE now() END
			WHERE reservation_id = $1 RETURNING `+cols, id, in.Status, table, ends)
		return err
	})
	if err != nil {
		return tableTaken(err)
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

type changeInput struct {
	ReservedFor   time.Time `json:"reserved_for"`
	PartySize     int       `json:"party_size"`
	Notes         string    `json:"notes"`
	CustomerName  string    `json:"customer_name"`
	CustomerPhone string    `json:"customer_phone"`
	TableID       *string   `json:"table_id"`
}

// change corrige una reserva próxima con las mismas reglas que al anotarla. No cambia el estado.
func (a *API) change(w http.ResponseWriter, r *http.Request) error {
	var in changeInput
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Notes) > 500 {
		return httpx.Invalid("Las notas admiten hasta 500 caracteres.")
	}
	var out Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx, id := r.Context(), chi.URLParam(r, "id")
		if err := lock(ctx, tx, auth.Tenant(r)); err != nil {
			return err
		}
		cur, err := byID(ctx, tx, id)
		if err != nil {
			return err
		}
		if cur.Status != "pending" && cur.Status != "confirmed" {
			return httpx.NewError(http.StatusConflict, "conflict", "Esa reserva ya no se puede cambiar.")
		}
		var account bool
		if err := tx.QueryRow(ctx, `SELECT customer_id IS NOT NULL FROM reservations.reservations WHERE reservation_id = $1`, id).Scan(&account); err != nil {
			return err
		}
		name, phone := cur.CustomerName, cur.CustomerPhone
		if !account {
			name, phone = strings.TrimSpace(in.CustomerName), in.CustomerPhone
			if err := checkContact(name, phone); err != nil {
				return err
			}
		}
		s, err := loadSettings(ctx, tx)
		if err != nil {
			return err
		}
		if in.PartySize < 1 || (in.PartySize != cur.PartySize && in.PartySize > s.MaxPartySize) {
			return httpx.Invalid("El número de personas no está permitido.")
		}
		moved := !in.ReservedFor.Equal(cur.ReservedFor)
		if moved {
			if !in.ReservedFor.After(time.Now()) {
				return httpx.Invalid("Elige un turno futuro.")
			}
			if from, until := s.window(auth.From(ctx).Role); in.ReservedFor.Before(from) || in.ReservedFor.After(until) {
				return httpx.NewError(http.StatusConflict, "too_soon", "Ese turno ya no se puede reservar. Elige otro.")
			}
			ok, err := s.isSlot(in.ReservedFor)
			if err != nil {
				return err
			}
			if !ok {
				return httpx.Invalid("Ese turno no existe en el horario del negocio.")
			}
		}
		// Corregir un nombre no se rechaza porque el turno ya esté lleno.
		if moved || in.PartySize > cur.PartySize {
			if err := capacity(ctx, tx, s, in.ReservedFor, in.PartySize, cur.LocationID, &id); err != nil {
				return err
			}
		}
		newTable := in.TableID != nil && (cur.TableID == nil || *cur.TableID != *in.TableID)
		ends := in.ReservedFor.Add(s.step())
		if !moved && !newTable && cur.EndsAt != nil {
			ends = *cur.EndsAt
		}
		if in.TableID != nil && (moved || newTable || in.PartySize != cur.PartySize) {
			if err := tableFree(ctx, tx, *in.TableID, cur.LocationID, in.PartySize, in.ReservedFor, ends, &id); err != nil {
				return err
			}
		}
		out, err = db.One[Reservation](ctx, tx, `UPDATE reservations.reservations SET reserved_for = $2, party_size = $3, notes = $4,
			customer_name = $5, customer_phone = nullif($6, ''), table_id = $7, ends_at = $8 WHERE reservation_id = $1 RETURNING `+cols,
			id, in.ReservedFor, in.PartySize, in.Notes, name, phone, in.TableID, ends)
		return err
	})
	if err != nil {
		return tableTaken(err)
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) getSettings(w http.ResponseWriter, r *http.Request) error {
	var out Settings
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = loadSettings(r.Context(), tx)
		out.StartEvery = int(out.every() / time.Minute)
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
	every, err := in.ownStart()
	if err != nil {
		return err
	}
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Settings](r.Context(), tx, `INSERT INTO reservations.settings
			(tenant_id, capacity_per_slot, max_party_size, slot_minutes, timezone, opening_hours, min_notice_minutes, max_days_ahead, start_every)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			ON CONFLICT (tenant_id) DO UPDATE SET capacity_per_slot = excluded.capacity_per_slot,
				max_party_size = excluded.max_party_size, slot_minutes = excluded.slot_minutes,
				timezone = excluded.timezone, opening_hours = excluded.opening_hours,
				min_notice_minutes = excluded.min_notice_minutes, max_days_ahead = excluded.max_days_ahead,
				start_every = excluded.start_every
			RETURNING `+settingsCols, auth.Tenant(r), in.CapacityPerSlot, in.MaxPartySize, in.SlotMinutes, in.Timezone, in.OpeningHours, in.MinNoticeMinutes, in.MaxDaysAhead, every)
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
