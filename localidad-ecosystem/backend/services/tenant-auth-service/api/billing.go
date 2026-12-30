package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// La suscripción se cobra por fuera (transferencia, QR o efectivo) y el
// superAdmin anota cada pago. El negocio la ve, pero no la cambia.

type payment struct {
	ID      int64   `json:"payment_id" db:"payment_id"`
	Concept string  `json:"concept" db:"concept"`
	Amount  float64 `json:"amount" db:"amount"`
	Method  string  `json:"method" db:"method"`
	// Qué meses paga: del primer día al último. null en la apertura.
	CoversFrom  *string    `json:"covers_from" db:"covers_from"`
	CoversUntil *string    `json:"covers_until" db:"covers_until"`
	Reference   string     `json:"reference" db:"reference"`
	Actor       string     `json:"actor" db:"actor"`
	PaidAt      time.Time  `json:"paid_at" db:"paid_at"`         // el día en que se cobró
	RecordedAt  time.Time  `json:"recorded_at" db:"recorded_at"` // cuándo se anotó
	VoidedAt    *time.Time `json:"voided_at" db:"voided_at"`
}

type plan struct {
	TenantID     string  `json:"tenant_id" db:"tenant_id"`
	SetupPrice   float64 `json:"setup_price" db:"setup_price"`
	MonthlyPrice float64 `json:"monthly_price" db:"monthly_price"`
	StartedOn    string  `json:"started_on" db:"started_on"`
	Notes        string  `json:"notes" db:"notes"`
	State        string  `json:"state" db:"state"`
	PaidUntil    *string `json:"paid_until" db:"paid_until"`
	DaysLeft     *int    `json:"days_left" db:"days_left"`
}

type billing struct {
	plan
	Payments []payment `json:"payments"`
}

// Hasta cuándo está pagado sin saltarse ningún mes. Quien pagó marzo y debe febrero, debe:
// un mes suelto más adelante no lo pone al día.
const paidUntilSQL = `SELECT min(p.covers_until) AS paid_until FROM tenancy.subscription_payments p
	WHERE p.voided_at IS NULL AND NOT EXISTS (SELECT 1 FROM tenancy.subscription_payments q WHERE q.tenant_id = p.tenant_id
		AND q.voided_at IS NULL AND q.covers_from <= p.covers_until AND q.covers_until > p.covers_until) AND `

// Sin ningún mes pagado, la suscripción vence el día en que empieza. Se avisa
// cinco días antes. "Hoy" es el de Ecuador, no el del servidor.
const planSQL = `SELECT t.tenant_id::text, coalesce(s.setup_price, 0)::float8 AS setup_price, coalesce(s.monthly_price, 0)::float8 AS monthly_price,
	coalesce(s.started_on, d.today)::text AS started_on, coalesce(s.notes, '') AS notes,
	CASE WHEN s.tenant_id IS NULL THEN 'sin_plan' WHEN d.due < d.today THEN 'vencida' WHEN d.due <= d.today + 5 THEN 'por_vencer' ELSE 'al_dia' END AS state,
	p.paid_until::text, d.due - d.today AS days_left
	FROM tenancy.tenants t LEFT JOIN tenancy.subscriptions s USING (tenant_id)
	LEFT JOIN LATERAL (` + paidUntilSQL + `p.tenant_id = t.tenant_id) p ON true
	CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'America/Guayaquil')::date AS today, coalesce(p.paid_until, s.started_on) AS due) d`

func loadBilling(ctx context.Context, tx pgx.Tx, id string) (b billing, err error) {
	if b.plan, err = db.One[plan](ctx, tx, planSQL+` WHERE t.tenant_id = $1`, id); err != nil {
		return b, err
	}
	b.Payments, err = db.List[payment](ctx, tx, `SELECT `+paymentCols+`
		FROM tenancy.subscription_payments p WHERE tenant_id = $1 ORDER BY payment_id DESC LIMIT 60`, id)
	return b, err
}

const paymentCols = `p.payment_id, p.concept, p.amount::float8 AS amount, p.method, p.covers_from::text, p.covers_until::text, p.reference, p.actor,
	p.paid_at, p.recorded_at, p.voided_at`

type networkPayment struct {
	TenantID    string `json:"tenant_id" db:"tenant_id"`
	DisplayName string `json:"display_name" db:"display_name"`
	payment
}

// listPayments es el registro de todos los cobros, del más nuevo al más antiguo. Los días
// son los de Ecuador, e incluyen los dos extremos.
func (a *API) listPayments(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	from, errFrom := time.Parse(time.DateOnly, q.Get("from"))
	to, errTo := time.Parse(time.DateOnly, q.Get("to"))
	if errFrom != nil || errTo != nil || to.Before(from) {
		return httpx.Invalid("Revisa las fechas: la primera no puede ser posterior a la última.")
	}
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]networkPayment, error) {
		return db.List[networkPayment](ctx, tx, `SELECT p.tenant_id::text, t.display_name, `+paymentCols+`
			FROM tenancy.subscription_payments p JOIN tenancy.tenants t USING (tenant_id)
			WHERE p.paid_at >= $1::text::timestamp AT TIME ZONE 'America/Guayaquil'
			AND p.paid_at < ($2::text::timestamp + interval '1 day') AT TIME ZONE 'America/Guayaquil'
			ORDER BY p.paid_at DESC, p.payment_id DESC LIMIT 2000`, from.Format(time.DateOnly), to.Format(time.DateOnly))
	})
}

func (a *API) getBilling(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (billing, error) {
		return loadBilling(ctx, tx, chi.URLParam(r, "tenant"))
	})
}

type billingRow struct {
	TenantID     string  `json:"tenant_id" db:"tenant_id"`
	DisplayName  string  `json:"display_name" db:"display_name"`
	Status       string  `json:"status" db:"status"`
	SetupPrice   float64 `json:"setup_price" db:"setup_price"`
	MonthlyPrice float64 `json:"monthly_price" db:"monthly_price"`
	State        string  `json:"state" db:"state"`
	PaidUntil    *string `json:"paid_until" db:"paid_until"`
	DaysLeft     *int    `json:"days_left" db:"days_left"`
	TotalPaid    float64 `json:"total_paid" db:"total_paid"`
}

func (a *API) listBilling(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]billingRow, error) {
		return db.List[billingRow](ctx, tx, `SELECT t.tenant_id::text, t.display_name, t.status, b.setup_price, b.monthly_price, b.state, b.paid_until, b.days_left,
			(SELECT coalesce(sum(amount), 0)::float8 FROM tenancy.subscription_payments p WHERE p.tenant_id = t.tenant_id AND voided_at IS NULL) AS total_paid
			FROM (`+planSQL+`) b JOIN tenancy.tenants t ON t.tenant_id = b.tenant_id
			WHERE t.status <> 'closed' ORDER BY b.days_left NULLS LAST, t.display_name`)
	})
}

func (a *API) setBilling(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		SetupPrice   float64 `json:"setup_price"`
		MonthlyPrice float64 `json:"monthly_price"`
		StartedOn    string  `json:"started_on"`
		Notes        string  `json:"notes"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if _, err := time.Parse(time.DateOnly, in.StartedOn); err != nil || in.SetupPrice < 0 || in.MonthlyPrice < 0 || len(in.Notes) > 500 {
		return httpx.Invalid("Revisa los valores y la fecha de inicio.")
	}
	id := chi.URLParam(r, "tenant")
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (billing, error) {
		if _, err := tx.Exec(ctx, `INSERT INTO tenancy.subscriptions (tenant_id, setup_price, monthly_price, started_on, notes)
			VALUES ($1, $2::float8, $3::float8, $4::date, $5) ON CONFLICT (tenant_id) DO UPDATE
			SET setup_price = excluded.setup_price, monthly_price = excluded.monthly_price, started_on = excluded.started_on, notes = excluded.notes`,
			id, in.SetupPrice, in.MonthlyPrice, in.StartedOn, strings.TrimSpace(in.Notes)); err != nil {
			return billing{}, err
		}
		return loadBilling(ctx, tx, id)
	})
}

func (a *API) addPayment(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Concept   string  `json:"concept"`
		Amount    float64 `json:"amount"`
		Method    string  `json:"method"`
		Months    int     `json:"months"`
		Reference string  `json:"reference"`
		// Primer día del primer mes que paga. Sin valor, el que sigue al último pagado.
		CoversFrom *string `json:"covers_from"`
		// El día en que se cobró. Sin valor, hoy.
		PaidOn *string `json:"paid_on"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Months == 0 {
		in.Months = 1
	}
	if in.Amount <= 0 || in.Amount > 100_000 || in.Months < 1 || in.Months > 24 || len(in.Reference) > 120 ||
		!slices.Contains([]string{"setup", "month"}, in.Concept) || !slices.Contains([]string{"cash", "transfer", "qr", "other"}, in.Method) {
		return httpx.Invalid("Revisa el valor, la forma de pago y los meses.")
	}
	for _, day := range []*string{in.CoversFrom, in.PaidOn} {
		if day == nil {
			continue
		}
		if _, err := time.Parse(time.DateOnly, *day); err != nil {
			return httpx.Invalid("Revisa el mes que paga y el día en que se cobró.")
		}
	}
	id, actor := chi.URLParam(r, "tenant"), scope(r).Actor
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (billing, error) {
		// El candado evita que dos pagos a la vez cubran el mismo mes.
		var started time.Time
		err := tx.QueryRow(ctx, `SELECT started_on FROM tenancy.subscriptions WHERE tenant_id = $1 FOR UPDATE`, id).Scan(&started)
		if errors.Is(err, pgx.ErrNoRows) {
			return billing{}, httpx.Invalid("Primero guarda los valores de la suscripción.")
		}
		if err != nil {
			return billing{}, err
		}
		var first, day time.Time
		var tooLate, repeated bool
		if err := tx.QueryRow(ctx, `SELECT coalesce($3::date, n.next), coalesce($4::date, t.today), coalesce($4::date > t.today, false),
				EXISTS (SELECT 1 FROM tenancy.subscription_payments WHERE tenant_id = $1 AND voided_at IS NULL AND covers_until > coalesce($3::date, n.next)
					AND covers_from < (coalesce($3::date, n.next) + make_interval(months => $5::int))::date)
			FROM (SELECT coalesce((`+paidUntilSQL+`p.tenant_id = $1), $2::date) AS next) n,
				(SELECT (now() AT TIME ZONE 'America/Guayaquil')::date AS today) t`, id, started, in.CoversFrom, in.PaidOn, max(in.Months, 1)).Scan(&first, &day, &tooLate, &repeated); err != nil {
			return billing{}, err
		}
		if limit := time.Now().AddDate(3, 0, 0); in.Concept == "month" && first.After(limit) {
			return billing{}, httpx.Invalid("Ese mes está muy lejos. Revisa desde cuándo paga.")
		}
		if tooLate {
			return billing{}, httpx.Invalid("El día del cobro no puede ser en el futuro.")
		}
		if in.Concept == "month" && repeated {
			return billing{}, httpx.NewError(http.StatusConflict, "month_paid", "Ese mes ya está pagado. Elige otro.")
		}
		// La hora del cobro solo importa si es de hoy; de otro día se guarda el mediodía.
		if _, err := tx.Exec(ctx, `INSERT INTO tenancy.subscription_payments (tenant_id, concept, amount, method, reference, actor, covers_from, covers_until, paid_at)
			SELECT $1::text, $2::text, $3::float8, $4::text, $5::text, $6::text,
				CASE WHEN $2::text = 'month' THEN $7::date END,
				CASE WHEN $2::text = 'month' THEN ($7::date + make_interval(months => $8::int))::date END,
				CASE WHEN $9::date = (now() AT TIME ZONE 'America/Guayaquil')::date THEN now()
					ELSE ($9::date + interval '12 hours') AT TIME ZONE 'America/Guayaquil' END`,
			id, in.Concept, in.Amount, in.Method, strings.TrimSpace(in.Reference), actor, first, in.Months, day); err != nil {
			return billing{}, err
		}
		return loadBilling(ctx, tx, id)
	})
}

func (a *API) voidPayment(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "tenant")
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (billing, error) {
		tag, err := tx.Exec(ctx, `UPDATE tenancy.subscription_payments SET voided_at = now(), voided_by = $3
			WHERE tenant_id = $1 AND payment_id = $2 AND voided_at IS NULL`, id, chi.URLParam(r, "payment"), scope(r).Actor)
		if err != nil {
			return billing{}, err
		}
		if tag.RowsAffected() == 0 {
			return billing{}, httpx.NotFound("Ese pago no existe o ya estaba anulado.")
		}
		return loadBilling(ctx, tx, id)
	})
}

// ---- Puestos promocionados del portal ------------------------------------------

type featured struct {
	ID          int64     `json:"featured_id" db:"featured_id"`
	TenantID    string    `json:"tenant_id" db:"tenant_id"`
	DisplayName string    `json:"display_name" db:"display_name"`
	StartsAt    time.Time `json:"starts_at" db:"starts_at"`
	EndsAt      time.Time `json:"ends_at" db:"ends_at"`
	IsCurrent   bool      `json:"is_current" db:"is_current"`
}

const featuredCols = `f.featured_id, f.tenant_id::text, t.display_name, f.starts_at, f.ends_at, now() BETWEEN f.starts_at AND f.ends_at AS is_current`

func (a *API) listFeatured(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]featured, error) {
		return db.List[featured](ctx, tx, `SELECT `+featuredCols+` FROM tenancy.featured f JOIN tenancy.tenants t USING (tenant_id)
			ORDER BY f.ends_at DESC LIMIT 100`)
	})
}

func (a *API) createFeatured(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		TenantID string    `json:"tenant_id"`
		StartsAt time.Time `json:"starts_at"`
		EndsAt   time.Time `json:"ends_at"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if !in.EndsAt.After(in.StartsAt) || !in.EndsAt.After(time.Now()) {
		return httpx.Invalid("La fecha final debe ser posterior a la inicial y no haber pasado.")
	}
	return respond(a, w, r, scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (featured, error) {
		return db.One[featured](ctx, tx, `WITH f AS (INSERT INTO tenancy.featured (tenant_id, starts_at, ends_at, actor)
			VALUES ($1, $2, $3, $4) RETURNING *) SELECT `+featuredCols+` FROM f JOIN tenancy.tenants t USING (tenant_id)`,
			in.TenantID, in.StartsAt, in.EndsAt, scope(r).Actor)
	})
}

func (a *API) deleteFeatured(w http.ResponseWriter, r *http.Request) error {
	return a.remove(w, r, `DELETE FROM tenancy.featured WHERE featured_id = $1`, chi.URLParam(r, "id"))
}
