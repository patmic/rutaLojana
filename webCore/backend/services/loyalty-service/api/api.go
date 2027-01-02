// Package api implementa los premios: estrellas por compra y canje en el local.
package api

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math"
	"math/big"
	"net/http"
	"strconv"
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

const (
	codeTTL    = 3 * time.Minute
	maxStamps  = 50 // por compra: un error de dígitos no debe regalar premios
	maxAdjust  = 100
	recentOver = 3 * time.Hour
)

type API struct {
	db        *db.DB
	tokens    *auth.Tokens
	hub       *sse.Hub
	ordersURL string
	client    *http.Client
	syncs     chan [2]string
}

func New(d *db.DB, t *auth.Tokens, h *sse.Hub, ordersURL string) *API {
	return &API{d, t, h, ordersURL, &http.Client{Timeout: 5 * time.Second}, make(chan [2]string, 500)}
}

func CustomerTopic(tenantID, customerID string) string { return tenantID + "/" + customerID }

func (a *API) Routes(r chi.Router) {
	// Solo entre servicios: el gateway no publica /internal.
	r.Method("DELETE", "/internal/customers/{customer}", httpx.Handler(a.forgetCustomer))

	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("GET", "/api/me/loyalty", httpx.Handler(a.network))
	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("POST", "/api/me/loyalty/code", httpx.Handler(a.createPass))
	r.Route("/api/loyalty", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.Method("GET", "/program", httpx.Handler(a.program))
		floor := auth.RequireJob(auth.Floor)
		r.With(auth.RequireRole(auth.Customer, auth.TenantStaff, auth.TenantAdmin, auth.Superadmin), floor).Get("/stream", a.stream)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer))
			r.Method("GET", "/card", httpx.Handler(a.card))
			r.Method("POST", "/code", httpx.Handler(a.createCode))
		})
		r.Group(func(r chi.Router) {
			// Quien recibe o cobra lee el código.
			r.Use(auth.RequireStaff, auth.RequireJob(auth.Dispatch, auth.Floor, auth.Reception))
			r.Method("GET", "/codes/{code}", httpx.Handler(a.readCode))
			r.Method("POST", "/codes/{code}/use", httpx.Handler(a.useCode))
		})
		// Despacho no ve la lista de clientes.
		r.With(auth.RequireStaff, floor).Method("GET", "/members", httpx.Handler(a.members))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("POST", "/members/{customer}/adjust", httpx.Handler(a.adjust))
			r.Method("GET", "/settings", httpx.Handler(a.getSettings))
			r.Method("PUT", "/settings", httpx.Handler(a.putSettings))
			r.Method("POST", "/rewards", httpx.Handler(a.createReward))
			r.Method("PUT", "/rewards/{id}", httpx.Handler(a.updateReward))
			r.Method("DELETE", "/rewards/{id}", httpx.Handler(a.deleteReward))
			r.Method("GET", "/summary", httpx.Handler(a.summary))
		})
	})
}

func (a *API) scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	return db.Scope{TenantID: auth.Tenant(r), Actor: c.Subject, Places: c.Places}
}

func respond[T any](a *API, w http.ResponseWriter, r *http.Request, s db.Scope, status int, fn func(ctx context.Context, tx pgx.Tx) (T, error)) error {
	var out T
	err := a.db.Tx(r.Context(), s, func(tx pgx.Tx) (err error) {
		out, err = fn(r.Context(), tx)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, status, out)
	return nil
}

// ---- Programa y premios ------------------------------------------------------------

type Reward struct {
	ID          string  `json:"reward_id" db:"reward_id"`
	Name        string  `json:"name" db:"name"`
	Description string  `json:"description" db:"description"`
	ImageURL    *string `json:"image_url" db:"image_url"`
	Cost        int     `json:"cost" db:"cost"`
	IsActive    bool    `json:"is_active" db:"is_active"`
}

// Level se alcanza con las estrellas ganadas en total, no con el saldo.
type Level struct {
	Name    string `json:"name"`
	From    int    `json:"from"`
	Benefit string `json:"benefit"`
}

func validLevels(levels []Level) bool {
	if len(levels) > 4 {
		return false
	}
	for i := range levels {
		l := &levels[i]
		l.Name, l.Benefit = strings.TrimSpace(l.Name), strings.TrimSpace(l.Benefit)
		if l.Name == "" || len(l.Name) > 40 || len(l.Benefit) > 160 || l.From > 1000 {
			return false
		}
		if (i == 0 && l.From != 0) || (i > 0 && l.From <= levels[i-1].From) {
			return false
		}
	}
	return true
}

type rules struct {
	IsActive       bool     `json:"is_active" db:"is_active"`
	EarnRule       string   `json:"earn_rule" db:"earn_rule"`
	AmountPerStamp *float64 `json:"amount_per_stamp" db:"amount_per_stamp"`
	Icon           string   `json:"icon" db:"icon"`
	Levels         []Level  `json:"levels" db:"levels"`
}

type Program struct {
	rules
	Rewards []Reward `json:"rewards"`
}

type settings struct {
	rules
	DailyLimit  int       `json:"daily_limit" db:"daily_limit"`
	ActiveSince time.Time `json:"-" db:"active_since"`
}

type settingsOut struct {
	settings
	Rewards []Reward `json:"rewards"`
}

const rulesCols = `is_active, earn_rule, amount_per_stamp::float8 AS amount_per_stamp, icon, levels`
const settingsCols = rulesCols + `, daily_limit, active_since`
const rewardCols = `reward_id::text, name, description, image_url, cost, is_active`

func loadSettings(ctx context.Context, tx pgx.Tx) (settings, error) {
	s, err := db.One[settings](ctx, tx, `SELECT `+settingsCols+` FROM loyalty.programs`)
	if errors.Is(err, pgx.ErrNoRows) {
		return settings{rules: rules{EarnRule: "visit", Icon: "estrella", Levels: []Level{}}, DailyLimit: 3}, nil
	}
	return s, err
}

func loadProgram(ctx context.Context, tx pgx.Tx) (Program, error) {
	s, err := loadSettings(ctx, tx)
	if err != nil {
		return Program{}, err
	}
	rewards, err := db.List[Reward](ctx, tx, `SELECT `+rewardCols+` FROM loyalty.rewards WHERE is_active ORDER BY cost, name`)
	return Program{s.rules, rewards}, err
}

// stamps dice cuántas estrellas da una compra. Se compara en centavos.
func (r rules) stamps(total float64) int {
	if r.EarnRule == "visit" {
		return 1
	}
	if r.AmountPerStamp == nil || *r.AmountPerStamp <= 0 {
		return 0
	}
	return min(int(math.Round(total*100))/max(int(math.Round(*r.AmountPerStamp*100)), 1), maxStamps)
}

func (a *API) program(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), http.StatusOK, loadProgram)
}

func (a *API) loadAll(ctx context.Context, tx pgx.Tx) (out settingsOut, err error) {
	if out.settings, err = loadSettings(ctx, tx); err != nil {
		return out, err
	}
	out.Rewards, err = db.List[Reward](ctx, tx, `SELECT `+rewardCols+` FROM loyalty.rewards ORDER BY cost, name`)
	return out, err
}

func (a *API) getSettings(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), http.StatusOK, a.loadAll)
}

func (a *API) putSettings(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		IsActive       bool     `json:"is_active"`
		EarnRule       string   `json:"earn_rule"`
		AmountPerStamp *float64 `json:"amount_per_stamp"`
		Icon           string   `json:"icon"`
		DailyLimit     int      `json:"daily_limit"`
		Levels         []Level  `json:"levels"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Levels == nil {
		in.Levels = []Level{}
	}
	if !validLevels(in.Levels) {
		return httpx.Invalid("Los niveles van de menos a más estrellas, el primero empieza en 0 y pueden ser hasta cuatro.")
	}
	if in.EarnRule == "visit" {
		in.AmountPerStamp = nil
	} else if in.AmountPerStamp == nil || *in.AmountPerStamp <= 0 {
		return httpx.Invalid("Escribe cada cuántos dólares se gana una estrella.")
	}
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (settingsOut, error) {
		// Un cambio de regla no vuelve a contar compras anteriores.
		if _, err := tx.Exec(ctx, `INSERT INTO loyalty.programs AS p (tenant_id, is_active, earn_rule, amount_per_stamp, icon, daily_limit, levels)
			VALUES ($1, $2, $3, $4::float8, $5, $6, $7) ON CONFLICT (tenant_id) DO UPDATE SET
			is_active = excluded.is_active, earn_rule = excluded.earn_rule, amount_per_stamp = excluded.amount_per_stamp,
			icon = excluded.icon, daily_limit = excluded.daily_limit, levels = excluded.levels,
			active_since = CASE WHEN (excluded.is_active AND NOT p.is_active) OR p.earn_rule <> excluded.earn_rule
				OR p.amount_per_stamp IS DISTINCT FROM excluded.amount_per_stamp THEN now() ELSE p.active_since END`,
			auth.Tenant(r), in.IsActive, in.EarnRule, in.AmountPerStamp, in.Icon, in.DailyLimit, in.Levels); err != nil {
			return settingsOut{}, err
		}
		return a.loadAll(ctx, tx)
	})
}

type rewardInput struct {
	Name        string  `json:"name"`
	Description string  `json:"description"`
	ImageURL    *string `json:"image_url"`
	Cost        int     `json:"cost"`
	IsActive    bool    `json:"is_active"`
}

func (in *rewardInput) decode(r *http.Request) (err error) {
	if err = httpx.Decode(r, in); err != nil {
		return err
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 80 || len(in.Description) > 300 || in.Cost < 1 || in.Cost > 100 {
		return httpx.Invalid("El premio necesita un nombre y entre 1 y 100 estrellas.")
	}
	in.ImageURL, err = httpx.AssetURL(in.ImageURL)
	return err
}

func (a *API) createReward(w http.ResponseWriter, r *http.Request) error {
	var in rewardInput
	if err := in.decode(r); err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (Reward, error) {
		return db.One[Reward](ctx, tx, `INSERT INTO loyalty.rewards (tenant_id, name, description, image_url, cost, is_active)
			VALUES ($1, $2, $3, $4, $5, $6) RETURNING `+rewardCols, auth.Tenant(r), in.Name, in.Description, in.ImageURL, in.Cost, in.IsActive)
	})
}

func (a *API) updateReward(w http.ResponseWriter, r *http.Request) error {
	var in rewardInput
	if err := in.decode(r); err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (Reward, error) {
		return db.One[Reward](ctx, tx, `UPDATE loyalty.rewards SET name = $2, description = $3, image_url = $4, cost = $5, is_active = $6
			WHERE reward_id = $1 RETURNING `+rewardCols, chi.URLParam(r, "id"), in.Name, in.Description, in.ImageURL, in.Cost, in.IsActive)
	})
}

func (a *API) deleteReward(w http.ResponseWriter, r *http.Request) error {
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `DELETE FROM loyalty.rewards WHERE reward_id = $1`, chi.URLParam(r, "id"))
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

// ---- Tarjeta del cliente --------------------------------------------------------------

type Movement struct {
	Delta     int       `json:"delta" db:"delta"`
	Reason    string    `json:"reason" db:"reason"`
	Detail    string    `json:"detail" db:"detail"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
}

type Card struct {
	Balance    int        `json:"balance"`
	Lifetime   int        `json:"lifetime"`
	Goal       *int       `json:"goal"`
	NextReward *string    `json:"next_reward"`
	Program    Program    `json:"program"`
	History    []Movement `json:"history"`
}

// next es el premio más barato que todavía no alcanza. Si alcanza para todos,
// el más caro: la tarjeta se muestra llena.
func next(rewards []Reward, balance int) *Reward {
	for i := range rewards { // vienen ordenados por costo
		if rewards[i].Cost > balance {
			return &rewards[i]
		}
	}
	if len(rewards) == 0 {
		return nil
	}
	return &rewards[len(rewards)-1]
}

func balance(ctx context.Context, tx pgx.Tx, customerID string) (now, lifetime int, err error) {
	err = tx.QueryRow(ctx, `SELECT coalesce(sum(delta), 0)::int, coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::int
		FROM loyalty.movements WHERE customer_id = $1`, customerID).Scan(&now, &lifetime)
	return now, lifetime, err
}

func (a *API) card(w http.ResponseWriter, r *http.Request) error {
	id := auth.From(r.Context()).Subject
	a.sync(r.Context(), auth.Tenant(r), id)
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (c Card, err error) {
		if c.Program, err = loadProgram(ctx, tx); err != nil {
			return c, err
		}
		if c.Balance, c.Lifetime, err = balance(ctx, tx, id); err != nil {
			return c, err
		}
		if n := next(c.Program.Rewards, c.Balance); n != nil {
			c.Goal, c.NextReward = &n.Cost, &n.Name
		}
		c.History, err = db.List[Movement](ctx, tx, `SELECT delta, reason, detail, created_at FROM loyalty.movements
			WHERE customer_id = $1 ORDER BY movement_id DESC LIMIT 30`, id)
		return c, err
	})
}

type networkCard struct {
	TenantID     string     `json:"tenant_id" db:"tenant_id"`
	Balance      int        `json:"balance" db:"balance"`
	Goal         *int       `json:"goal" db:"goal"`
	NextReward   *string    `json:"next_reward" db:"next_reward"`
	Icon         string     `json:"icon" db:"icon"`
	LastMovement *time.Time `json:"last_movement" db:"last_movement"`
}

// network es el pasaporte: una tarjeta por negocio donde el cliente ya ganó algo.
func (a *API) network(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, db.Scope{CustomerID: auth.From(r.Context()).Subject}, http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]networkCard, error) {
		return db.List[networkCard](ctx, tx, `SELECT m.tenant_id::text, b.balance, n.cost AS goal, n.name AS next_reward, p.icon, b.last_movement
			FROM loyalty.members m JOIN loyalty.programs p USING (tenant_id)
			CROSS JOIN LATERAL (SELECT coalesce(sum(delta), 0)::int AS balance, max(created_at) AS last_movement
				FROM loyalty.movements v WHERE v.tenant_id = m.tenant_id AND v.customer_id = m.customer_id) b
			LEFT JOIN LATERAL (SELECT name, cost FROM loyalty.rewards w WHERE w.tenant_id = m.tenant_id AND w.is_active
				ORDER BY w.cost <= b.balance, CASE WHEN w.cost > b.balance THEN w.cost ELSE -w.cost END LIMIT 1) n ON true
			ORDER BY b.last_movement DESC NULLS LAST`)
	})
}

func (a *API) stream(w http.ResponseWriter, r *http.Request) {
	c := auth.From(r.Context())
	topic := auth.Tenant(r)
	if c.Role == auth.Customer {
		topic = CustomerTopic(topic, c.Subject)
	}
	ch, cancel := a.hub.Subscribe(topic)
	defer cancel()
	sse.Stream(w, r, c.ExpiresAt.Time, ch)
}

// ---- Código en la caja -------------------------------------------------------------------

// lock pone en fila los movimientos de una persona: con dos canjes a la vez, el
// segundo ve el saldo que dejó el primero.
func lock(ctx context.Context, tx pgx.Tx, tenantID, customerID string) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('loyalty:' || $1::text || '/' || $2::text, 0))`, tenantID, customerID)
	return err
}

type codeOut struct {
	Code      string    `json:"code" db:"code"`
	ExpiresAt time.Time `json:"expires_at" db:"expires_at"`
	RewardID  *string   `json:"reward_id" db:"reward_id"`
}

func notEnough() error {
	return httpx.NewError(http.StatusConflict, "not_enough", "Todavía no alcanzan las estrellas para ese premio.")
}

func (a *API) createCode(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		RewardID *string `json:"reward_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	c, tenant := auth.From(r.Context()), auth.Tenant(r)
	return withCode(tenantCodes, func(code string) error {
		return respond(a, w, r, a.scope(r), http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (codeOut, error) {
			s, err := loadSettings(ctx, tx)
			if err != nil {
				return codeOut{}, err
			}
			if !s.IsActive {
				return codeOut{}, httpx.NewError(http.StatusConflict, "program_inactive", "Este negocio todavía no da premios.")
			}
			if in.RewardID != nil {
				var cost int
				if err := tx.QueryRow(ctx, `SELECT cost FROM loyalty.rewards WHERE reward_id = $1 AND is_active`, *in.RewardID).Scan(&cost); err != nil {
					return codeOut{}, err
				}
				now, _, err := balance(ctx, tx, c.Subject)
				if err != nil {
					return codeOut{}, err
				}
				if now < cost {
					return codeOut{}, notEnough()
				}
			}
			if err := join(ctx, tx, tenant, c.Subject, c.Name); err != nil {
				return codeOut{}, err
			}
			if _, err := tx.Exec(ctx, `DELETE FROM loyalty.codes WHERE expires_at < now()`); err != nil {
				return codeOut{}, err
			}
			return db.One[codeOut](ctx, tx, `INSERT INTO loyalty.codes (tenant_id, customer_id, code, reward_id, expires_at)
				VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))
				ON CONFLICT (tenant_id, customer_id) DO UPDATE SET code = excluded.code, reward_id = excluded.reward_id, expires_at = excluded.expires_at
				RETURNING code, expires_at, reward_id::text`, tenant, c.Subject, code, in.RewardID, codeTTL.Seconds())
		})
	})
}

// Cada clase de código tiene su mitad de los números: uno dictado no puede ser de
// dos personas a la vez.
const (
	tenantCodes = 0       // 000000 a 499999: de un negocio, para sumar o canjear
	passCodes   = 500_000 // 500000 a 999999: de toda la ruta, para sumar
)

func isPass(code string) bool { return len(code) == 6 && code[0] >= '5' && code[0] <= '9' }

func withCode(from int64, try func(code string) error) error {
	var err error
	for range 5 { // otro cliente puede tener el mismo número en este momento
		var n *big.Int
		if n, err = rand.Int(rand.Reader, big.NewInt(500_000)); err != nil {
			return err
		}
		err = try(fmt.Sprintf("%06d", from+n.Int64()))
		var pg *pgconn.PgError
		if !errors.As(err, &pg) || pg.Code != "23505" {
			break
		}
	}
	return err
}

// createPass da el código que sirve en cualquier negocio de la ruta.
func (a *API) createPass(w http.ResponseWriter, r *http.Request) error {
	c := auth.From(r.Context())
	return withCode(passCodes, func(code string) error {
		return respond(a, w, r, db.Scope{CustomerID: c.Subject}, http.StatusCreated, func(ctx context.Context, tx pgx.Tx) (codeOut, error) {
			return db.One[codeOut](ctx, tx, `INSERT INTO loyalty.passes (customer_id, customer_name, code, expires_at)
				VALUES ($1, $2, $3, now() + make_interval(secs => $4))
				ON CONFLICT (customer_id) DO UPDATE SET customer_name = excluded.customer_name, code = excluded.code, expires_at = excluded.expires_at
				RETURNING code, expires_at, NULL::text AS reward_id`, c.Subject, c.Name, code, codeTTL.Seconds())
		})
	})
}

func join(ctx context.Context, tx pgx.Tx, tenantID, customerID, name string) error {
	_, err := tx.Exec(ctx, `INSERT INTO loyalty.members (tenant_id, customer_id, customer_name) VALUES ($1, $2, $3)
		ON CONFLICT (tenant_id, customer_id) DO UPDATE SET customer_name = excluded.customer_name`, tenantID, customerID, name)
	return err
}

type codeRow struct {
	CustomerID   string    `db:"customer_id"`
	CustomerName string    `db:"customer_name"`
	RewardID     *string   `db:"reward_id"`
	RewardName   *string   `db:"reward_name"`
	Cost         *int      `db:"cost"`
	ExpiresAt    time.Time `db:"expires_at"`
}

func loadCode(ctx context.Context, tx pgx.Tx, code string) (c codeRow, err error) {
	if isPass(code) {
		// La base solo deja ver el código que se declara aquí.
		if _, err = tx.Exec(ctx, `SELECT set_config('app.pass_code', $1, true)`, code); err != nil {
			return c, err
		}
		c, err = db.One[codeRow](ctx, tx, `SELECT customer_id::text, customer_name, NULL::text AS reward_id, NULL::text AS reward_name,
			NULL::int AS cost, expires_at FROM loyalty.passes WHERE code = $1`, code)
	} else {
		c, err = db.One[codeRow](ctx, tx, `SELECT c.customer_id::text, m.customer_name, c.reward_id::text, w.name AS reward_name, w.cost, c.expires_at
		FROM loyalty.codes c JOIN loyalty.members m USING (tenant_id, customer_id) LEFT JOIN loyalty.rewards w USING (tenant_id, reward_id)
		WHERE c.code = $1 AND c.expires_at > now()`, code)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		err = httpx.NotFound("Ese código no existe o ya venció. Pide al cliente uno nuevo.")
	}
	return c, err
}

type codeInfo struct {
	Code string `json:"code"`
	// Para buscar sus reservas y pedidos en este negocio.
	CustomerID    string    `json:"customer_id"`
	CustomerName  string    `json:"customer_name"`
	Balance       int       `json:"balance"`
	RewardName    *string   `json:"reward_name"`
	Cost          *int      `json:"cost"`
	NeedsAmount   bool      `json:"needs_amount"`
	AlreadyEarned bool      `json:"already_earned"`
	ExpiresAt     time.Time `json:"expires_at"`
}

func (a *API) readCode(w http.ResponseWriter, r *http.Request) error {
	code := chi.URLParam(r, "code")
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (codeInfo, error) {
		s, err := loadSettings(ctx, tx)
		if err != nil {
			return codeInfo{}, err
		}
		c, err := loadCode(ctx, tx, code)
		if err != nil {
			return codeInfo{}, err
		}
		out := codeInfo{Code: code, CustomerID: c.CustomerID, CustomerName: c.CustomerName, RewardName: c.RewardName, Cost: c.Cost,
			NeedsAmount: c.RewardID == nil && s.EarnRule == "amount", ExpiresAt: c.ExpiresAt}
		if out.Balance, _, err = balance(ctx, tx, c.CustomerID); err != nil {
			return codeInfo{}, err
		}
		// Un pedido pagado en la app ya sumó: se avisa para no dar la estrella dos veces.
		err = tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM loyalty.movements WHERE customer_id = $1 AND reason = 'order'
			AND created_at > now() - make_interval(secs => $2))`, c.CustomerID, recentOver.Seconds()).Scan(&out.AlreadyEarned)
		return out, err
	})
}

type receipt struct {
	CustomerName string  `json:"customer_name"`
	Stamps       int     `json:"stamps"`
	Balance      int     `json:"balance"`
	RewardName   *string `json:"reward_name"`
}

func (a *API) useCode(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Amount *float64 `json:"amount"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	code, tenant, actor := chi.URLParam(r, "code"), auth.Tenant(r), auth.From(r.Context()).Email
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (receipt, error) {
		s, err := loadSettings(ctx, tx)
		if err != nil {
			return receipt{}, err
		}
		c, err := loadCode(ctx, tx, code)
		if err != nil {
			return receipt{}, err
		}
		if err := lock(ctx, tx, tenant, c.CustomerID); err != nil {
			return receipt{}, err
		}
		// Con el candado puesto, el código solo lo gasta una de dos peticiones.
		spend := `DELETE FROM loyalty.codes WHERE code = $1 AND customer_id = $2`
		if isPass(code) {
			spend = `DELETE FROM loyalty.passes WHERE code = $1 AND customer_id = $2`
		}
		tag, err := tx.Exec(ctx, spend, code, c.CustomerID)
		if err != nil {
			return receipt{}, err
		}
		if tag.RowsAffected() == 0 {
			return receipt{}, httpx.NewError(http.StatusConflict, "code_used", "Ese código ya se usó.")
		}
		// Con el código de la ruta puede ser su primera vez en este negocio.
		if isPass(code) {
			if !s.IsActive {
				return receipt{}, httpx.NewError(http.StatusConflict, "program_inactive", "Este negocio todavía no da premios.")
			}
			if err := join(ctx, tx, tenant, c.CustomerID, c.CustomerName); err != nil {
				return receipt{}, err
			}
		}
		now, _, err := balance(ctx, tx, c.CustomerID)
		if err != nil {
			return receipt{}, err
		}
		delta, reason, detail := 0, "visit", "Compra en el local"
		if c.Cost != nil {
			if now < *c.Cost {
				return receipt{}, notEnough()
			}
			delta, reason, detail = -*c.Cost, "redeem", *c.RewardName
		} else {
			if s.EarnRule == "amount" && in.Amount == nil {
				return receipt{}, httpx.Invalid("Escribe el valor de la compra.")
			}
			total := 0.0
			if in.Amount != nil {
				total = *in.Amount
			}
			if delta = s.stamps(total); delta < 1 {
				return receipt{}, httpx.Invalid("Esa compra no alcanza para una estrella.")
			}
			var today int
			if err := tx.QueryRow(ctx, `SELECT coalesce(sum(delta), 0)::int FROM loyalty.movements WHERE customer_id = $1 AND reason = 'visit'
				AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Guayaquil') AT TIME ZONE 'America/Guayaquil'`, c.CustomerID).Scan(&today); err != nil {
				return receipt{}, err
			}
			if today+delta > s.DailyLimit {
				return receipt{}, httpx.NewError(http.StatusConflict, "daily_limit", "Esta persona ya recibió las estrellas permitidas por hoy.")
			}
		}
		if err := add(ctx, tx, tenant, c.CustomerID, delta, reason, detail, actor); err != nil {
			return receipt{}, err
		}
		return receipt{c.CustomerName, delta, now + delta, c.RewardName}, nil
	})
}

func add(ctx context.Context, tx pgx.Tx, tenantID, customerID string, delta int, reason, detail, actor string) error {
	_, err := tx.Exec(ctx, `INSERT INTO loyalty.movements (tenant_id, customer_id, delta, reason, detail, actor)
		VALUES ($1, $2, $3, $4, $5, $6)`, tenantID, customerID, delta, reason, detail, actor)
	return err
}

// ---- Clientes con tarjeta ------------------------------------------------------------------

type Member struct {
	CustomerID   string     `json:"customer_id" db:"customer_id"`
	CustomerName string     `json:"customer_name" db:"customer_name"`
	Balance      int        `json:"balance" db:"balance"`
	Lifetime     int        `json:"lifetime" db:"lifetime"`
	JoinedAt     time.Time  `json:"joined_at" db:"joined_at"`
	LastMovement *time.Time `json:"last_movement" db:"last_movement"`
}

const memberSQL = `SELECT m.customer_id::text, m.customer_name, coalesce(sum(v.delta), 0)::int AS balance,
	coalesce(sum(v.delta) FILTER (WHERE v.delta > 0), 0)::int AS lifetime, m.joined_at, max(v.created_at) AS last_movement
	FROM loyalty.members m LEFT JOIN loyalty.movements v USING (tenant_id, customer_id)`
const memberGroup = ` GROUP BY m.tenant_id, m.customer_id`

func (a *API) members(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) ([]Member, error) {
		return db.List[Member](ctx, tx, memberSQL+memberGroup+` ORDER BY last_movement DESC NULLS LAST LIMIT 500`)
	})
}

func (a *API) adjust(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Delta  int    `json:"delta"`
		Detail string `json:"detail"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Detail = strings.TrimSpace(in.Detail)
	if in.Delta == 0 || in.Delta < -maxAdjust || in.Delta > maxAdjust || in.Detail == "" || len(in.Detail) > 200 {
		return httpx.Invalid("Escribe cuántas estrellas y el motivo.")
	}
	id, tenant := chi.URLParam(r, "customer"), auth.Tenant(r)
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (Member, error) {
		if err := lock(ctx, tx, tenant, id); err != nil {
			return Member{}, err
		}
		now, _, err := balance(ctx, tx, id)
		if err != nil {
			return Member{}, err
		}
		if now+in.Delta < 0 {
			return Member{}, httpx.Invalid("Esa persona tiene " + strconv.Itoa(now) + " estrellas: no se pueden quitar más.")
		}
		if err := add(ctx, tx, tenant, id, in.Delta, "adjust", in.Detail, auth.From(ctx).Email); err != nil {
			return Member{}, err
		}
		return db.One[Member](ctx, tx, memberSQL+` WHERE m.customer_id = $1`+memberGroup, id)
	})
}

type rewardCount struct {
	Name  string `json:"name" db:"name"`
	Total int    `json:"total" db:"total"`
}

type summaryTotals struct {
	Members  int `json:"members" db:"members"`
	New      int `json:"new_members" db:"new_members"`
	Stamps   int `json:"stamps" db:"stamps"`
	Redeemed int `json:"redeemed" db:"redeemed"`
}

type summaryOut struct {
	Days int `json:"days"`
	summaryTotals
	Rewards []rewardCount `json:"rewards"`
}

func (a *API) summary(w http.ResponseWriter, r *http.Request) error {
	days, err := strconv.Atoi(r.URL.Query().Get("days"))
	if err != nil || days < 1 || days > 90 {
		days = 30
	}
	return respond(a, w, r, a.scope(r), http.StatusOK, func(ctx context.Context, tx pgx.Tx) (s summaryOut, err error) {
		s.Days = days
		if s.summaryTotals, err = db.One[summaryTotals](ctx, tx, `SELECT (SELECT count(*)::int FROM loyalty.members) AS members,
			(SELECT count(*)::int FROM loyalty.members WHERE joined_at > now() - make_interval(days => $1)) AS new_members,
			coalesce(sum(delta) FILTER (WHERE reason IN ('order', 'visit')), 0)::int AS stamps,
			(count(*) FILTER (WHERE reason = 'redeem'))::int AS redeemed
			FROM loyalty.movements WHERE created_at > now() - make_interval(days => $1)`, days); err != nil {
			return s, err
		}
		s.Rewards, err = db.List[rewardCount](ctx, tx, `SELECT detail AS name, count(*)::int AS total FROM loyalty.movements
			WHERE reason = 'redeem' AND created_at > now() - make_interval(days => $1) GROUP BY detail ORDER BY total DESC LIMIT 10`, days)
		return s, err
	})
}

func (a *API) forgetCustomer(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "customer")
	err := a.db.Tx(r.Context(), db.Scope{CustomerID: id}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `DELETE FROM loyalty.passes WHERE customer_id = $1`, id); err != nil {
			return err
		}
		_, err := tx.Exec(r.Context(), `DELETE FROM loyalty.members WHERE customer_id = $1`, id)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}
