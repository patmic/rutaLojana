package api

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Caja --------------------------------------------------------------------------------
//
// El equipo cuenta a ciegas: abre, anota lo que entra o sale y cuenta al cerrar, sin ver
// cuánto debería haber. La gerencia ve lo esperado y la diferencia.

type cashMovement struct {
	Kind   string    `json:"kind"`
	Amount float64   `json:"amount"`
	Reason string    `json:"reason"`
	Actor  string    `json:"actor"`
	At     time.Time `json:"at"`
}

// takings es lo cobrado, por forma de pago.
type takings struct {
	Orders   int     `json:"orders" db:"orders"`
	Sales    float64 `json:"sales" db:"sales"`
	Cash     float64 `json:"cash" db:"cash"`
	Card     float64 `json:"card" db:"card"`
	QR       float64 `json:"qr" db:"qr"`
	Transfer float64 `json:"transfer" db:"transfer"`
}

const takingsCols = `count(*)::int AS orders, coalesce(sum(total), 0)::float8 AS sales,
	coalesce(sum(CASE WHEN payment_method = 'cash' THEN total ELSE (pay_split->>'cash')::numeric END), 0)::float8 AS cash,
	coalesce(sum(CASE WHEN payment_method = 'card' THEN total ELSE (pay_split->>'card')::numeric END), 0)::float8 AS card,
	coalesce(sum(CASE WHEN payment_method = 'qr' THEN total ELSE (pay_split->>'qr')::numeric END), 0)::float8 AS qr,
	coalesce(sum(CASE WHEN payment_method = 'transfer' THEN total ELSE (pay_split->>'transfer')::numeric END), 0)::float8 AS transfer`

type cashShift struct {
	ID           string         `json:"shift_id" db:"shift_id"`
	LocationID   *string        `json:"location_id" db:"location_id"`
	LocationName string         `json:"location_name" db:"location_name"`
	Opening      float64        `json:"opening" db:"opening"`
	OpenedBy     string         `json:"opened_by" db:"opened_by"`
	OpenedAt     time.Time      `json:"opened_at" db:"opened_at"`
	Counted      *float64       `json:"counted" db:"counted"`
	Note         string         `json:"note" db:"note"`
	ClosedBy     string         `json:"closed_by" db:"closed_by"`
	ClosedAt     *time.Time     `json:"closed_at" db:"closed_at"`
	Movements    []cashMovement `json:"movements" db:"movements"`
	// Solo para la gerencia; null para el equipo.
	Expected *float64 `json:"expected" db:"expected"`
	Takings  *takings `json:"takings" db:"takings"`
}

// La columna expected de una caja abierta se calcula; la de una cerrada queda como fue.
const shiftSQL = `SELECT s.shift_id::text, s.location_id::text, s.location_name, s.opening::float8 AS opening, s.opened_by, s.opened_at,
	s.counted::float8 AS counted, s.note, s.closed_by, s.closed_at, m.list AS movements,
	coalesce(s.expected::float8, s.opening::float8 + t.cash + m.net) AS expected, to_jsonb(t) AS takings
	FROM orders.cash_shifts s
	CROSS JOIN LATERAL (SELECT ` + takingsCols + ` FROM orders.orders o WHERE o.status = 'paid'
		AND o.paid_at >= s.opened_at AND o.paid_at <= coalesce(s.closed_at, 'infinity')
		AND o.location_id IS NOT DISTINCT FROM s.location_id) t
	CROSS JOIN LATERAL (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'amount', amount, 'reason', reason, 'actor', actor, 'at', created_at)
			ORDER BY movement_id), '[]') AS list,
		coalesce(sum(CASE kind WHEN 'in' THEN amount ELSE -amount END), 0)::float8 AS net
		FROM orders.cash_movements x WHERE x.shift_id = s.shift_id) m `

// blind quita lo que el equipo no ve.
func (s *cashShift) blind(c *auth.Claims) {
	if !c.CanManage() {
		s.Expected, s.Takings = nil, nil
	}
}

type cashState struct {
	Shift *cashShift `json:"shift"` // null: la caja está cerrada
}

func openShift(ctx context.Context, tx pgx.Tx, place *string) (cashShift, error) {
	s, err := db.One[cashShift](ctx, tx, shiftSQL+`WHERE s.closed_at IS NULL AND s.location_id IS NOT DISTINCT FROM $1::uuid`, place)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, conflict("cash_closed", "La caja está cerrada. Ábrela primero.")
	}
	return s, err
}

// respondShift ejecuta fn y devuelve la caja abierta, o la que fn cerró.
func (a *API) respondShift(w http.ResponseWriter, r *http.Request, place *string, fn func(ctx context.Context, tx pgx.Tx) (string, error)) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out cashState, err error) {
		// Abrir, anotar y cerrar van de a uno, y esperan a los cobros que estén a medias.
		if _, err := tx.Exec(ctx, `SELECT orders.cash_lock($1, true)`, auth.Tenant(r)); err != nil {
			return out, err
		}
		id, err := fn(ctx, tx)
		if err != nil {
			return out, err
		}
		s, err := db.One[cashShift](ctx, tx, shiftSQL+`WHERE s.shift_id = $1`, id)
		if err != nil {
			return out, err
		}
		s.blind(auth.From(ctx))
		return cashState{&s}, nil
	})
}

func (a *API) cash(w http.ResponseWriter, r *http.Request) error {
	var place *string // sin ?location= es el local principal
	if v := r.URL.Query().Get("location"); v != "" {
		place = &v
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out cashState, err error) {
		s, err := openShift(ctx, tx, place)
		var closed *httpx.Error
		if errors.As(err, &closed) {
			return out, nil
		}
		if err != nil {
			return out, err
		}
		s.blind(auth.From(ctx))
		return cashState{&s}, nil
	})
}

const maxCash = 1_000_000

func validMoney(v float64) bool { return v >= 0 && v <= maxCash }

func (a *API) openCash(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		LocationID *string `json:"location_id"`
		Opening    float64 `json:"opening"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !validMoney(in.Opening) {
		return httpx.Invalid("Escribe con cuánto efectivo empieza la caja.")
	}
	return a.respondShift(w, r, in.LocationID, func(ctx context.Context, tx pgx.Tx) (id string, err error) {
		err = tx.QueryRow(ctx, `INSERT INTO orders.cash_shifts (tenant_id, location_id, opening, opened_by, opened_at)
			VALUES ($1, $2, round($3::float8::numeric, 2), $4, clock_timestamp())
			ON CONFLICT DO NOTHING RETURNING shift_id::text`, auth.Tenant(r), in.LocationID, in.Opening, actor(auth.From(ctx))).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", conflict("cash_open", "La caja ya está abierta.")
		}
		return id, err
	})
}

func (a *API) moveCash(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		LocationID *string `json:"location_id"`
		Kind       string  `json:"kind"`
		Amount     float64 `json:"amount"`
		Reason     string  `json:"reason"`
		// Repetir el envío no anota el dinero dos veces.
		RequestKey *string `json:"request_key"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Reason = strings.TrimSpace(in.Reason)
	if (in.Kind != "in" && in.Kind != "out") || toCents(in.Amount) <= 0 || !validMoney(in.Amount) ||
		in.Reason == "" || utf8.RuneCountInString(in.Reason) > 120 {
		return httpx.Invalid("Escribe cuánto dinero es y para qué.")
	}
	return a.respondShift(w, r, in.LocationID, func(ctx context.Context, tx pgx.Tx) (string, error) {
		s, err := openShift(ctx, tx, in.LocationID)
		if err != nil {
			return "", err
		}
		tag, err := tx.Exec(ctx, `INSERT INTO orders.cash_movements (tenant_id, shift_id, kind, amount, reason, actor, request_key)
			VALUES ($1, $2, $3, round($4::float8::numeric, 2), $5, $6, $7)
			ON CONFLICT (tenant_id, request_key) WHERE request_key IS NOT NULL DO NOTHING`, auth.Tenant(r), s.ID, in.Kind, in.Amount, in.Reason, actor(auth.From(ctx)), in.RequestKey)
		if err != nil || tag.RowsAffected() > 0 {
			return s.ID, err
		}
		// Ya había llegado. Si ahora trae otro valor, no se puede contestar que quedó anotado.
		var amount float64
		var same bool
		if err := tx.QueryRow(ctx, `SELECT amount::float8, kind = $2 AND amount = round($3::float8::numeric, 2) AND reason = $4
			FROM orders.cash_movements WHERE request_key = $1::uuid`, in.RequestKey, in.Kind, in.Amount, in.Reason).Scan(&amount, &same); err != nil {
			return "", err
		}
		if !same {
			return "", conflict("already_sent", fmt.Sprintf("Ya se había anotado antes, por $%.2f. Revisa la lista de la caja.", amount))
		}
		return s.ID, nil
	})
}

func (a *API) closeCash(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		LocationID *string `json:"location_id"`
		Counted    float64 `json:"counted"`
		Note       string  `json:"note"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Note = strings.TrimSpace(in.Note)
	if !validMoney(in.Counted) || utf8.RuneCountInString(in.Note) > 300 {
		return httpx.Invalid("Escribe cuánto efectivo contaste. La nota admite 300 caracteres.")
	}
	return a.respondShift(w, r, in.LocationID, func(ctx context.Context, tx pgx.Tx) (string, error) {
		s, err := openShift(ctx, tx, in.LocationID)
		if err != nil {
			return "", err
		}
		tag, err := tx.Exec(ctx, `UPDATE orders.cash_shifts SET closed_at = clock_timestamp(), closed_by = $2, counted = round($3::float8::numeric, 2),
			expected = round($4::float8::numeric, 2), note = $5 WHERE shift_id = $1 AND closed_at IS NULL`,
			s.ID, actor(auth.From(ctx)), in.Counted, *s.Expected, in.Note)
		if err == nil && tag.RowsAffected() == 0 {
			err = conflict("cash_closed", "Alguien acaba de cerrar la caja.")
		}
		return s.ID, err
	})
}

func (a *API) cashHistory(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]cashShift, error) {
		return db.List[cashShift](ctx, tx, shiftSQL+`WHERE s.closed_at IS NOT NULL ORDER BY s.closed_at DESC LIMIT 60`)
	})
}
