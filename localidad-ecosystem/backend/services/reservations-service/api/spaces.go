package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// Area es una parte del local. Con una foto de 360 grados, las mesas se eligen
// tocándolas; siempre se pueden elegir también en la lista.
type Area struct {
	ID          string  `json:"area_id" db:"area_id"`
	Name        string  `json:"name" db:"name"`
	PanoramaURL *string `json:"panorama_url" db:"panorama_url"`
	Credit      string  `json:"credit" db:"credit"`
	InitialYaw  float64 `json:"initial_yaw" db:"initial_yaw"`
	Position    int     `json:"position" db:"position"`
	LocationID  *string `json:"location_id" db:"location_id"` // null es el local principal
	Tables      []Table `json:"tables" db:"tables"`
}

type Table struct {
	ID       string   `json:"table_id" db:"table_id"`
	AreaID   string   `json:"area_id" db:"area_id"`
	Label    string   `json:"label" db:"label"`
	Seats    int      `json:"seats" db:"seats"`
	Note     string   `json:"note" db:"note"`
	Yaw      *float64 `json:"yaw" db:"yaw"`
	Pitch    *float64 `json:"pitch" db:"pitch"`
	IsActive bool     `json:"is_active" db:"is_active"`
	Position int      `json:"position" db:"position"`
}

const tableCols = `table_id::text, area_id::text, label, seats, note, yaw, pitch, is_active, position`
const areaCols = `area_id::text, name, panorama_url, credit, initial_yaw, position, location_id::text,
	(SELECT coalesce(jsonb_agg(to_jsonb(t) - 'tenant_id' - 'location_id' ORDER BY t.position, t.label), '[]')
	FROM reservations.tables t WHERE t.area_id = areas.area_id) AS tables`

func one[T any](a *API, w http.ResponseWriter, r *http.Request, status int, sql string, args ...any) error {
	var out T
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[T](r.Context(), tx, sql, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, status, out)
	return nil
}

func (a *API) areas(r *http.Request) (out []Area, err error) {
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[Area](r.Context(), tx, `SELECT `+areaCols+` FROM reservations.areas ORDER BY position, name`)
		return err
	})
	return out, err
}

func (a *API) listAreas(w http.ResponseWriter, r *http.Request) error {
	out, err := a.areas(r)
	if err == nil {
		httpx.JSON(w, http.StatusOK, out)
	}
	return err
}

// spaces es lo que ve el cliente: sin mesas apagadas ni zonas vacías.
func (a *API) spaces(w http.ResponseWriter, r *http.Request) error {
	all, err := a.areas(r)
	if err != nil {
		return err
	}
	out := []Area{}
	for _, area := range all {
		tables := []Table{}
		for _, t := range area.Tables {
			if t.IsActive {
				tables = append(tables, t)
			}
		}
		if area.Tables = tables; len(tables) > 0 {
			out = append(out, area)
		}
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

type areaInput struct {
	Name        string  `json:"name"`
	PanoramaURL *string `json:"panorama_url"`
	Credit      string  `json:"credit"`
	InitialYaw  float64 `json:"initial_yaw"`
	Position    int     `json:"position"`
	LocationID  *string `json:"location_id"`
}

func (in *areaInput) decode(r *http.Request) (err error) {
	if err = httpx.Decode(r, in); err != nil {
		return err
	}
	if len(in.Credit) > 200 {
		return httpx.Invalid("El crédito de la foto admite hasta 200 caracteres.")
	}
	in.Name = strings.TrimSpace(in.Name)
	in.PanoramaURL, err = httpx.AssetURL(in.PanoramaURL)
	return err
}

func (a *API) createArea(w http.ResponseWriter, r *http.Request) error {
	var in areaInput
	if err := in.decode(r); err != nil {
		return err
	}
	return one[Area](a, w, r, http.StatusCreated, `INSERT INTO reservations.areas (tenant_id, name, panorama_url, credit, initial_yaw, position, location_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING `+areaCols, auth.Tenant(r), in.Name, in.PanoramaURL, in.Credit, in.InitialYaw, in.Position, in.LocationID)
}

func (a *API) updateArea(w http.ResponseWriter, r *http.Request) error {
	var in areaInput
	if err := in.decode(r); err != nil {
		return err
	}
	return one[Area](a, w, r, http.StatusOK, `UPDATE reservations.areas SET name = $2, panorama_url = $3, credit = $4, initial_yaw = $5, position = $6, location_id = $7
		WHERE area_id = $1 RETURNING `+areaCols, chi.URLParam(r, "id"), in.Name, in.PanoramaURL, in.Credit, in.InitialYaw, in.Position, in.LocationID)
}

type tableInput struct {
	AreaID   string   `json:"area_id"`
	Label    string   `json:"label"`
	Seats    int      `json:"seats"`
	Note     string   `json:"note"`
	Yaw      *float64 `json:"yaw"`
	Pitch    *float64 `json:"pitch"`
	IsActive bool     `json:"is_active"`
	Position int      `json:"position"`
}

func (in *tableInput) decode(r *http.Request) error {
	if err := httpx.Decode(r, in); err != nil {
		return err
	}
	in.Label = strings.TrimSpace(in.Label)
	if in.Label == "" || len(in.Label) > 20 || in.Seats < 1 || in.Seats > 50 || len(in.Note) > 120 {
		return httpx.Invalid("La mesa necesita un nombre de hasta 20 caracteres y entre 1 y 50 puestos.")
	}
	return nil
}

func (a *API) createTable(w http.ResponseWriter, r *http.Request) error {
	var in tableInput
	if err := in.decode(r); err != nil {
		return err
	}
	return one[Table](a, w, r, http.StatusCreated, `INSERT INTO reservations.tables (tenant_id, area_id, label, seats, note, yaw, pitch, is_active, position)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING `+tableCols,
		auth.Tenant(r), in.AreaID, in.Label, in.Seats, in.Note, in.Yaw, in.Pitch, in.IsActive, in.Position)
}

func (a *API) updateTable(w http.ResponseWriter, r *http.Request) error {
	var in tableInput
	if err := in.decode(r); err != nil {
		return err
	}
	return one[Table](a, w, r, http.StatusOK, `UPDATE reservations.tables SET area_id = $2, label = $3, seats = $4, note = $5, yaw = $6, pitch = $7,
		is_active = $8, position = $9 WHERE table_id = $1 RETURNING `+tableCols,
		chi.URLParam(r, "id"), in.AreaID, in.Label, in.Seats, in.Note, in.Yaw, in.Pitch, in.IsActive, in.Position)
}

func (a *API) deleteArea(w http.ResponseWriter, r *http.Request) error {
	return a.exec(w, r, `DELETE FROM reservations.areas WHERE area_id = $1`, chi.URLParam(r, "id"))
}

func (a *API) deleteTable(w http.ResponseWriter, r *http.Request) error {
	return a.exec(w, r, `DELETE FROM reservations.tables WHERE table_id = $1`, chi.URLParam(r, "id"))
}

func (a *API) exec(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), sql, args...)
		if err == nil && tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// tableFree revisa la mesa que eligió el cliente. La base lo impide de todos
// modos; aquí se responde con un mensaje claro.
func tableFree(ctx context.Context, tx pgx.Tx, id string, place *string, party int, from, to time.Time, except *string) error {
	t, err := db.One[Table](ctx, tx, `SELECT `+tableCols+` FROM reservations.tables
		WHERE table_id = $1 AND is_active AND location_id IS NOT DISTINCT FROM $2::uuid`, id, place)
	if err != nil {
		return err
	}
	if party > t.Seats {
		return httpx.Invalid("Esa mesa es más pequeña que tu grupo. Elige otra.")
	}
	var taken bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM reservations.reservations WHERE table_id = $1
		AND status IN ('pending', 'confirmed', 'seated') AND reservation_id IS DISTINCT FROM $4::uuid AND tstzrange(reserved_for, ends_at) && tstzrange($2, $3))`, id, from, to, except).Scan(&taken); err != nil {
		return err
	}
	if taken {
		return httpx.NewError(http.StatusConflict, "table_taken", "Esa mesa acaba de ocuparse. Elige otra.")
	}
	return nil
}

type tablesNow struct {
	TakenTables []string `json:"taken_tables" db:"taken_tables"`
}

// reservedNow son las mesas con reserva para este momento o el turno que sigue: a
// quien pide para servirse en el local no se le ofrecen. La suya sí, y también la de
// quien se sentó sin reserva: el que pide desde ahí es él.
func (a *API) reservedNow(w http.ResponseWriter, r *http.Request) error {
	var mine *string
	if c := auth.From(r.Context()); c.Role == auth.Customer {
		mine = &c.Subject
	}
	return one[tablesNow](a, w, r, http.StatusOK, `SELECT coalesce(array_agg(DISTINCT table_id::text), '{}') AS taken_tables
		FROM reservations.reservations WHERE table_id IS NOT NULL AND status IN ('pending', 'confirmed', 'seated')
		AND ($1::uuid IS NULL OR customer_id IS DISTINCT FROM $1::uuid)
		AND NOT ($2 AND status = 'seated' AND customer_id IS NULL)
		AND tstzrange(reserved_for, ends_at) && tstzrange(now(), now() +
			make_interval(mins => coalesce((SELECT slot_minutes FROM reservations.settings), 60)))`, mine, !isStaff(r))
}

func isStaff(r *http.Request) bool {
	role := auth.From(r.Context()).Role
	return role != auth.Customer && role != auth.Visitor
}

func (a *API) assignTable(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TableID *string `json:"table_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return a.update(w, r, `UPDATE reservations.reservations SET table_id = $2, ends_at = coalesce(ends_at, reserved_for +
		make_interval(mins => coalesce((SELECT slot_minutes FROM reservations.settings), 60))) WHERE reservation_id = $1
		AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM reservations.tables t WHERE t.table_id = $2::uuid
			AND t.location_id IS NOT DISTINCT FROM reservations.location_id))`, chi.URLParam(r, "id"), in.TableID)
}

// ---- El cliente en toda la ruta ------------------------------------------------------

type networkReservation struct {
	TenantID string `json:"tenant_id" db:"tenant_id"`
	Reservation
}

func (a *API) network(w http.ResponseWriter, r *http.Request) error {
	out := []networkReservation{}
	err := a.db.Tx(r.Context(), db.Scope{CustomerID: auth.From(r.Context()).Subject}, func(tx pgx.Tx) (err error) {
		out, err = db.List[networkReservation](r.Context(), tx, `SELECT tenant_id::text, `+cols+` FROM reservations.reservations
			ORDER BY reserved_for DESC LIMIT 50`)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) forgetCustomer(w http.ResponseWriter, r *http.Request) error {
	err := a.db.Tx(r.Context(), db.Scope{}, func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `SELECT reservations.forget_customer($1)`, chi.URLParam(r, "customer"))
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// ---- Sentar sin reserva -----------------------------------------------------------------

const minStay = 15 * time.Minute

// stay dice hasta cuándo ocupa la mesa quien se sienta ahora con una reserva para booked: una
// duración de turno, recortada a la siguiente reserva. Falso si la siguiente no le deja lugar.
func stay(now, booked time.Time, step time.Duration, next *time.Time) (time.Time, bool) {
	ends := now.Add(step)
	// Llegó tan temprano que su turno no habría empezado al terminar.
	if !ends.After(booked) {
		ends = booked.Add(step)
	}
	if next == nil || !next.Before(ends) {
		return ends, true
	}
	return *next, !next.Before(now.Add(minStay)) && next.After(booked)
}

func stayAt(ctx context.Context, tx pgx.Tx, table string, except *string, booked time.Time, step time.Duration) (time.Time, error) {
	now := time.Now()
	limit, _ := stay(now, booked, step, nil)
	var next *time.Time
	if err := tx.QueryRow(ctx, `SELECT min(reserved_for) FROM reservations.reservations WHERE table_id = $1
		AND status IN ('pending', 'confirmed', 'seated') AND ends_at > $2 AND reserved_for < $3
		AND reservation_id IS DISTINCT FROM $4::uuid`, table, now, limit, except).Scan(&next); err != nil {
		return limit, err
	}
	ends, ok := stay(now, booked, step, next)
	if !ok {
		return ends, httpx.NewError(http.StatusConflict, "table_taken", "Esa mesa está ocupada o tiene una reserva muy pronto. Elige otra mesa.")
	}
	return ends, nil
}

// nobodySeated impide sentar encima de quien no se ha marcado que se fue. Pasadas 10 horas
// se da por olvidado, igual que en la pantalla del salón.
func nobodySeated(ctx context.Context, tx pgx.Tx, table string, except *string) error {
	var label, name string
	err := tx.QueryRow(ctx, `SELECT t.label, r.customer_name FROM reservations.reservations r
		JOIN reservations.tables t ON t.table_id = r.table_id
		WHERE r.table_id = $1 AND r.status = 'seated' AND r.reservation_id IS DISTINCT FROM $2::uuid
		AND coalesce(r.seated_at, r.reserved_for) > now() - interval '10 hours' LIMIT 1`, table, except).Scan(&label, &name)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if name == noName {
		name = "un grupo sin reserva"
	}
	return httpx.NewError(http.StatusConflict, "table_taken", "En la "+label+" sigue sentado "+name+". Elige otra mesa.")
}

const noName = "Sin reserva"

// walkIn anota a quien llega sin reserva. Con mesa, se sienta ahora y la mesa queda ocupada
// para las reservas en línea, hasta que se libere o termine el turno. Sin mesa, espera.
func (a *API) walkIn(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TableID       *string `json:"table_id"`
		LocationID    *string `json:"location_id"`
		PartySize     int     `json:"party_size"`
		CustomerName  string  `json:"customer_name"`
		CustomerPhone string  `json:"customer_phone"`
		RequestKey    *string `json:"request_key"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.CustomerName = strings.TrimSpace(in.CustomerName); in.CustomerName == "" {
		in.CustomerName = noName
	}
	if in.PartySize < 1 || in.PartySize > 50 || utf8.RuneCountInString(in.CustomerName) > 120 {
		return httpx.Invalid("Di cuántas personas son. El nombre admite hasta 120 caracteres.")
	}
	if in.CustomerPhone != "" && !validPhone(in.CustomerPhone) {
		return httpx.Invalid(badPhone)
	}
	var out Reservation
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx := r.Context()
		if err := lock(ctx, tx, auth.Tenant(r)); err != nil {
			return err
		}
		if in.RequestKey != nil {
			before, err := db.One[Reservation](ctx, tx, `SELECT `+cols+` FROM reservations.reservations
				WHERE request_key = $1::uuid AND customer_id IS NULL`, in.RequestKey)
			if err == nil {
				out = before
				if before.PartySize != in.PartySize || before.CustomerName != in.CustomerName {
					return alreadySent(before)
				}
				return nil
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		status, place, ends := "waiting", in.LocationID, (*time.Time)(nil)
		if in.TableID != nil {
			if err := tx.QueryRow(ctx, `SELECT location_id::text FROM reservations.tables WHERE table_id = $1 AND is_active`, in.TableID).Scan(&place); err != nil {
				return err
			}
			s, err := loadSettings(ctx, tx)
			if err != nil {
				return err
			}
			if err := nobodySeated(ctx, tx, *in.TableID, nil); err != nil {
				return err
			}
			until, err := stayAt(ctx, tx, *in.TableID, nil, time.Now(), s.step())
			if err != nil {
				return err
			}
			status, ends = "seated", &until
		}
		var err error
		out, err = db.One[Reservation](ctx, tx, `INSERT INTO reservations.reservations
			(tenant_id, customer_name, customer_phone, party_size, reserved_for, status, table_id, ends_at, location_id, request_key, seated_at)
			VALUES ($1, $2, nullif($3, ''), $4, now(), $5, $6, $7, $8, $9, CASE WHEN $6::uuid IS NOT NULL THEN now() END) RETURNING `+cols,
			auth.Tenant(r), in.CustomerName, in.CustomerPhone, in.PartySize, status, in.TableID, ends, place, in.RequestKey)
		return err
	})
	if err != nil {
		return tableTaken(err)
	}
	httpx.JSON(w, http.StatusCreated, out)
	return nil
}
