package api

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Bitácora de pedidos atendidos ---------------------------------------------------

type logStep struct {
	Step   string    `json:"step"`
	Actor  *string   `json:"actor"` // null en lo anterior a la bitácora
	Detail string    `json:"detail"`
	At     time.Time `json:"at"`
}

type loggedOrder struct {
	Order
	Steps []logStep `json:"steps" db:"steps"`
}

// actor es el nombre con el que queda cada paso en la bitácora. Del cliente no
// se guarda quién es: puede borrar su cuenta.
func actor(c *auth.Claims) string {
	switch c.Role {
	case auth.Customer:
		return "Cliente"
	case auth.Superadmin:
		return "superAdmin"
	}
	name := c.Name
	if name == "" {
		name = c.Email
	}
	profile := map[string]string{"": "Gerencia", auth.Dispatch: "Despachos", auth.Floor: "Salón", auth.Reception: "Recepción", auth.Kitchen: "Cocina"}[c.Job]
	return name + " (" + profile + ")"
}

// firstName es el nombre de un actor de la bitácora, para decírselo a un compañero.
func firstName(actor string) string {
	name, _, _ := strings.Cut(actor, " (")
	if name == "" || strings.Contains(name, "@") {
		return "Otra persona"
	}
	return name
}

const maxLog = 500

// orderLog devuelve los pedidos ya cerrados, del más nuevo al más antiguo. Los
// días se cuentan en la hora de Ecuador.
func (a *API) orderLog(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	from, errFrom := time.Parse(time.DateOnly, q.Get("from"))
	to, errTo := time.Parse(time.DateOnly, q.Get("to"))
	if errFrom != nil || errTo != nil || to.Before(from) {
		return httpx.Invalid("Revisa las fechas: la primera no puede ser posterior a la última.")
	}
	closed := `status = 'paid' AND kitchen_status = 'delivered'`
	switch q.Get("result") {
	case "", "attended":
	case "cancelled":
		closed = `status = 'cancelled'`
	default:
		return httpx.Invalid("El resultado debe ser attended o cancelled.")
	}
	limit, err := strconv.Atoi(q.Get("limit"))
	if err != nil || limit < 1 || limit > maxLog {
		limit = 50
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]loggedOrder, error) {
		return db.List[loggedOrder](ctx, tx, `SELECT `+cols+`,
			(SELECT coalesce(jsonb_agg(jsonb_build_object('step', l.step, 'actor', l.actor, 'detail', l.detail, 'at', l.logged_at) ORDER BY l.log_id), '[]')
			FROM orders.order_log l WHERE l.order_id = orders.order_id) AS steps
			FROM orders.orders WHERE `+closed+`
			AND created_at >= $1::text::timestamp AT TIME ZONE 'America/Guayaquil'
			AND created_at < ($2::text::timestamp + interval '1 day') AT TIME ZONE 'America/Guayaquil'
			AND ($3 = '' OR order_number::text = $3 OR strpos(lower(customer_name), lower($3)) > 0)
			ORDER BY created_at DESC LIMIT $4`,
			from.Format(time.DateOnly), to.Format(time.DateOnly), strings.TrimSpace(q.Get("q")), limit)
	})
}
