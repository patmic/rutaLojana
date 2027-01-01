package api

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Cupones ---------------------------------------------------------------------------
//
// La promoción dice cuánto vale y hasta cuándo, y es de promos-service. Aquí está quién tiene
// cada cupón y en qué pedido se usó. Lo reclama la persona en la app o se lo da el equipo.

// promo es una promoción vigente que lleva cupón.
type promo struct {
	ID            string    `json:"promotion_id"`
	Title         string    `json:"title"`
	Kind          string    `json:"kind"`
	DiscountValue *float64  `json:"discount_value"`
	CouponCode    *string   `json:"coupon_code"`
	CouponLimit   *int      `json:"coupon_limit"`
	EndsAt        time.Time `json:"ends_at"`
	ProductIDs    []string  `json:"product_ids"`
	ProductName   string    `json:"product_name"`
	OneUnit       bool      `json:"one_unit"`
}

func (p promo) deal() deal {
	return deal{p.Kind, p.DiscountValue, p.ProductIDs, p.ProductName, p.OneUnit}
}

// promos son las que se pueden usar ahora: una en pausa o terminada no descuenta, aunque
// alguien ya tenga su cupón.
func (a *API) promos(r *http.Request) ([]promo, error) {
	var all []promo
	if err := a.ask(r, a.promosURL+"/api/promos/current", &all); err != nil {
		return nil, err
	}
	return slices.DeleteFunc(all, func(p promo) bool { return p.CouponCode == nil || p.Kind == "announcement" }), nil
}

func (a *API) promo(r *http.Request, id string) (promo, error) {
	all, err := a.promos(r)
	if err != nil {
		return promo{}, err
	}
	if i := slices.IndexFunc(all, func(p promo) bool { return p.ID == strings.ToLower(id) }); i >= 0 {
		return all[i], nil
	}
	return promo{}, conflict("coupon_unavailable", "Ese cupón ya no está vigente.")
}

// Coupon trae también cuánto vale, para que la pantalla lo calcule antes de aplicarlo.
type Coupon struct {
	ID string `json:"coupon_id" db:"coupon_id"`
	// De una promoción de la página, o de un papel impreso.
	PromotionID *string   `json:"promotion_id" db:"promotion_id"`
	OfferID     *string   `json:"offer_id" db:"offer_id"`
	Code        string    `json:"code" db:"code"`
	Title       string    `json:"title" db:"title"`
	ExpiresAt   time.Time `json:"expires_at" db:"expires_at"`
	// free, applied (en un pedido sin pagar), used o expired.
	State string `json:"state" db:"state"`
	deal
}

const couponCols = `c.coupon_id::text, c.promotion_id::text, c.offer_id::text, c.code, c.title, c.expires_at, coalesce(
	(SELECT CASE WHEN bool_or(o.status = 'paid') THEN 'used' ELSE 'applied' END FROM orders.orders o
		WHERE o.coupon_id = c.coupon_id AND o.status <> 'cancelled' HAVING count(*) > 0),
	CASE WHEN c.expires_at <= now() THEN 'expired' ELSE 'free' END) AS state,
	coalesce(f.kind, '') AS kind, f.discount_value::float8 AS discount_value, coalesce(f.product_ids::text[], '{}') AS product_ids,
	coalesce(f.product_name, '') AS product_name, f.offer_id IS NOT NULL AS one_unit`

const couponFrom = ` FROM orders.coupons c LEFT JOIN orders.coupon_offers f USING (offer_id) `

// unused deja fuera el cupón que ya va en un pedido.
const unused = `NOT EXISTS (SELECT 1 FROM orders.orders o WHERE o.coupon_id = c.coupon_id AND o.status <> 'cancelled')`

// today pone al día lo que nadie ha usado: la gerencia pudo pausar la promoción o alargarla.
func today(list []Coupon, promos []promo) []Coupon {
	for i := range list {
		c := &list[i]
		if c.PromotionID == nil {
			continue
		}
		if c.State != "free" && c.State != "expired" {
			continue
		}
		if at := slices.IndexFunc(promos, func(p promo) bool { return p.ID == *c.PromotionID }); at >= 0 {
			p := promos[at]
			c.State, c.Code, c.Title, c.ExpiresAt, c.deal = "free", *p.CouponCode, p.Title, p.EndsAt, p.deal()
		} else {
			c.State = "expired"
		}
	}
	return list
}

func (a *API) myCoupons(w http.ResponseWriter, r *http.Request) error {
	promos, err := a.promos(r)
	if err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Coupon, error) {
		out, err := db.List[Coupon](ctx, tx, `SELECT `+couponCols+couponFrom+`WHERE c.customer_id = $1
			ORDER BY claimed_at DESC LIMIT 50`, auth.From(ctx).Subject)
		return today(out, promos), err
	})
}

type networkCoupon struct {
	TenantID string `json:"tenant_id" db:"tenant_id"`
	Coupon
}

// networkCoupons son los que tiene sin usar, en toda la ruta.
func (a *API) networkCoupons(w http.ResponseWriter, r *http.Request) error {
	scope := db.Scope{CustomerID: auth.From(r.Context()).Subject}
	return respond(a, w, r, scope, func(ctx context.Context, tx pgx.Tx) ([]networkCoupon, error) {
		return db.List[networkCoupon](ctx, tx, `SELECT c.tenant_id::text, `+couponCols+couponFrom+`
			WHERE c.expires_at > now() AND `+unused+` ORDER BY c.expires_at LIMIT 50`)
	})
}

// grant da el cupón, o devuelve el que esa persona ya tiene de la misma promoción.
func grant(ctx context.Context, tx pgx.Tx, tenant string, p promo, customer *string, name, by string) (id string, err error) {
	// Uno a la vez por promoción: dos personas no se llevan el último.
	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('coupon:' || $1::text, 0))`, p.ID); err != nil {
		return "", err
	}
	if customer != nil {
		err = tx.QueryRow(ctx, `UPDATE orders.coupons SET code = $3, title = $4, expires_at = $5
			WHERE promotion_id = $1 AND customer_id = $2 RETURNING coupon_id::text`, p.ID, customer, *p.CouponCode, p.Title, p.EndsAt).Scan(&id)
		if !errors.Is(err, pgx.ErrNoRows) {
			return id, err
		}
	}
	if p.CouponLimit != nil {
		// Uno entregado sin cuenta cuenta mientras su pedido siga en pie.
		var given int
		if err = tx.QueryRow(ctx, `SELECT count(*)::int FROM orders.coupons c WHERE promotion_id = $1
			AND (customer_id IS NOT NULL OR NOT `+unused+`)`, p.ID).Scan(&given); err != nil {
			return "", err
		}
		if given >= *p.CouponLimit {
			return "", conflict("coupon_gone", "Ya se entregaron todos los cupones de esta promoción.")
		}
	}
	err = tx.QueryRow(ctx, `INSERT INTO orders.coupons (tenant_id, promotion_id, code, title, customer_id, customer_name, given_by, expires_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING coupon_id::text`,
		tenant, p.ID, *p.CouponCode, p.Title, customer, name, by, p.EndsAt).Scan(&id)
	return id, err
}

func oneCoupon(ctx context.Context, tx pgx.Tx, id string) (Coupon, error) {
	return db.One[Coupon](ctx, tx, `SELECT `+couponCols+couponFrom+`WHERE c.coupon_id = $1`, id)
}

// claimCoupon: la persona se lo queda en su cuenta. Repetirlo devuelve el mismo.
func (a *API) claimCoupon(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		PromotionID string `json:"promotion_id"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	c := auth.From(r.Context())
	if c.Guest {
		return auth.NeedsAccount()
	}
	p, err := a.promo(r, in.PromotionID)
	if err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (Coupon, error) {
		id, err := grant(ctx, tx, auth.Tenant(r), p, &c.Subject, c.Name, "")
		if err != nil {
			return Coupon{}, err
		}
		return oneCoupon(ctx, tx, id)
	})
}

// giveCoupon: el equipo se lo guarda a quien mostró su QR.
func (a *API) giveCoupon(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		PromotionID  string `json:"promotion_id"`
		CustomerID   string `json:"customer_id"`
		CustomerName string `json:"customer_name"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.CustomerName = strings.TrimSpace(in.CustomerName)
	if in.CustomerID == "" || utf8.RuneCountInString(in.CustomerName) > 120 {
		return httpx.Invalid("Lee primero el QR del cliente.")
	}
	p, err := a.promo(r, in.PromotionID)
	if err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (Coupon, error) {
		id, err := grant(ctx, tx, auth.Tenant(r), p, &in.CustomerID, in.CustomerName, actor(auth.From(ctx)))
		if err != nil {
			return Coupon{}, err
		}
		return oneCoupon(ctx, tx, id)
	})
}

// customerCoupons son los que puede usar hoy una persona (?customer=) o quienes hicieron unos
// pedidos (?orders=, separados por comas).
func (a *API) customerCoupons(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	who, orders := q.Get("customer"), strings.Split(q.Get("orders"), ",")
	if (who == "") == (orders[0] == "") || len(orders) > maxTogether {
		return httpx.Invalid("Indica de quién son los cupones.")
	}
	promos, err := a.promos(r)
	if err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Coupon, error) {
		sql, arg := `c.customer_id = $1::uuid`, any(who)
		if who == "" {
			sql, arg = `c.customer_id IN (SELECT customer_id FROM orders.orders WHERE order_id = ANY($1::uuid[]) AND NOT is_guest)`, any(orders)
		}
		out, err := db.List[Coupon](ctx, tx, `SELECT `+couponCols+couponFrom+`WHERE `+sql+` AND `+unused+` ORDER BY expires_at`, arg)
		return slices.DeleteFunc(today(out, promos), func(c Coupon) bool { return c.State != "free" }), err
	})
}

// applyCoupon descuenta un cupón en una cuenta. De una promoción: usa el que la persona tenía y, si
// no tenía, se le da en este momento, también a quien no usa la app. De una tanda: el que la persona
// guardó, o el del papel que trae.
func (a *API) applyCoupon(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs    []string `json:"order_ids"`
		PromotionID *string  `json:"promotion_id"`
		OfferID     *string  `json:"offer_id"`
		Card        *string  `json:"card"`
		// Solo en un 2 × 1 sin plato: cuánto valen los que no se cobran.
		Amount *float64 `json:"amount"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if (in.PromotionID == nil) == (in.OfferID == nil) {
		return httpx.Invalid("Elige un cupón.")
	}
	var p promo
	if in.PromotionID != nil {
		var err error
		if p, err = a.promo(r, *in.PromotionID); err != nil {
			return err
		}
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Order, error) {
		heads, err := lock(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		var subtotal int64
		applied := 0
		for _, o := range heads {
			if err := o.editable(); err != nil {
				return nil, err
			}
			subtotal += toCents(o.Subtotal)
			if o.CouponID != nil {
				c, err := oneCoupon(ctx, tx, *o.CouponID)
				if err != nil {
					return nil, err
				}
				if !same(c.PromotionID, in.PromotionID) || !same(c.OfferID, in.OfferID) {
					return nil, conflict("has_discount", "Esta cuenta ya lleva otro cupón. Quítalo primero.")
				}
				applied++
			} else if o.Discount > 0 {
				return nil, conflict("has_discount", "Esta cuenta ya tiene un descuento. Quítalo primero.")
			}
		}
		// Otro compañero ya lo puso, o se repitió el toque.
		if applied == len(heads) {
			return together(ctx, tx, in.OrderIDs)
		}
		if applied > 0 {
			return nil, conflict("has_discount", "Una parte de esta cuenta ya lleva el cupón. Quítalo primero.")
		}
		d := p.deal()
		if in.OfferID != nil {
			if d, err = offerDeal(ctx, tx, *in.OfferID); err != nil {
				return nil, err
			}
		}
		lines, err := db.List[line](ctx, tx, `SELECT product_id::text, unit_price::float8 AS price, quantity FROM orders.order_items
			WHERE order_id = ANY($1::uuid[])`, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		amount, known := d.worth(lines, subtotal)
		if !known {
			if c := auth.From(ctx); c.Role == auth.TenantStaff && !c.Does(auth.Dispatch) {
				return nil, httpx.NewError(http.StatusForbidden, "forbidden", "Este descuento lo calcula quien cobra: despacho o gerencia.")
			}
			if in.Amount == nil || toCents(*in.Amount) > subtotal {
				return nil, httpx.Invalid("Escribe cuánto valen los platos que no se cobran.")
			}
			amount = toCents(*in.Amount)
		}
		if amount <= 0 {
			return nil, d.useless()
		}
		var id string
		if in.OfferID != nil {
			id, err = offerCoupon(ctx, tx, r, *in.OfferID, in.Card, in.OrderIDs)
		} else {
			id, err = couponFor(ctx, tx, r, p, in.OrderIDs)
		}
		if err != nil {
			return nil, err
		}
		var code string
		if err := tx.QueryRow(ctx, `UPDATE orders.orders SET coupon = c.code FROM orders.coupons c
			WHERE order_id = ANY($1::uuid[]) AND c.coupon_id = $2 RETURNING c.code`, in.OrderIDs, id).Scan(&code); err != nil {
			return nil, err
		}
		return cut(ctx, tx, r, heads, amount, "Cupón "+code, &id)
	})
}

func same(a, b *string) bool {
	return (a == nil) == (b == nil) && (a == nil || strings.EqualFold(*a, *b))
}

type buyer struct {
	ID   string `db:"customer_id"`
	Name string `db:"customer_name"`
}

// buyers son las personas con cuenta detrás de unos pedidos.
func buyers(ctx context.Context, tx pgx.Tx, orders []string) ([]buyer, []string, error) {
	people, err := db.List[buyer](ctx, tx, `SELECT DISTINCT ON (customer_id) customer_id::text, customer_name FROM orders.orders
		WHERE order_id = ANY($1::uuid[]) AND customer_id IS NOT NULL AND NOT is_guest ORDER BY customer_id`, orders)
	ids := make([]string, len(people))
	for i, who := range people {
		ids[i] = who.ID
	}
	return people, ids, err
}

func usedBy(name string) error {
	return conflict("coupon_used", name+" ya usó este cupón. Es uno por persona.")
}

// couponFor busca de quién es la cuenta. Con varias personas vale el cupón que alguna tenga.
func couponFor(ctx context.Context, tx pgx.Tx, r *http.Request, p promo, orders []string) (string, error) {
	people, ids, err := buyers(ctx, tx, orders)
	if err != nil {
		return "", err
	}
	// Reservado: si dos meseros lo aplican a la vez en cuentas distintas, el segundo espera y ya no lo encuentra.
	var id string
	err = tx.QueryRow(ctx, `SELECT coupon_id::text FROM orders.coupons WHERE promotion_id = $1 AND customer_id = ANY($2::uuid[])
		ORDER BY EXISTS (SELECT 1 FROM orders.orders o WHERE o.coupon_id = coupons.coupon_id AND o.status <> 'cancelled'), claimed_at
		LIMIT 1 FOR UPDATE`, p.ID, ids).Scan(&id)
	if err == nil {
		var free bool
		if err := tx.QueryRow(ctx, `SELECT `+unused+` FROM orders.coupons c WHERE coupon_id = $1`, id).Scan(&free); err != nil {
			return "", err
		}
		if free {
			return id, nil
		}
		if len(people) == 1 {
			return "", usedBy(people[0].Name)
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	by := actor(auth.From(ctx))
	if len(people) == 1 {
		return grant(ctx, tx, auth.Tenant(r), p, &people[0].ID, people[0].Name, by)
	}
	return grant(ctx, tx, auth.Tenant(r), p, nil, "", by)
}

// removeCoupon deshace un cupón puesto por error. Los demás descuentos los quita quien cobra.
func (a *API) removeCoupon(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		OrderIDs []string `json:"order_ids"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]Order, error) {
		heads, err := lock(ctx, tx, in.OrderIDs)
		if err != nil {
			return nil, err
		}
		with := slices.DeleteFunc(heads, func(o orderHead) bool { return o.CouponID == nil })
		if len(with) > 0 {
			if _, err := cut(ctx, tx, r, with, 0, "", nil); err != nil {
				return nil, err
			}
		}
		return together(ctx, tx, in.OrderIDs)
	})
}

type couponCount struct {
	PromotionID string `json:"promotion_id" db:"promotion_id"`
	Claimed     int    `json:"claimed" db:"claimed"`
	Used        int    `json:"used" db:"used"`
}

// couponSummary dice a la gerencia cuántos se entregaron y cuántos se usaron de cada promoción.
func (a *API) couponSummary(w http.ResponseWriter, r *http.Request) error {
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) ([]couponCount, error) {
		return db.List[couponCount](ctx, tx, `SELECT promotion_id::text, count(*) FILTER (WHERE customer_id IS NOT NULL OR state <> 'free')::int AS claimed,
			count(*) FILTER (WHERE state = 'used')::int AS used
			FROM (SELECT c.promotion_id, c.customer_id, CASE
				WHEN EXISTS (SELECT 1 FROM orders.orders o WHERE o.coupon_id = c.coupon_id AND o.status = 'paid') THEN 'used'
				WHEN `+unused+` THEN 'free' ELSE 'applied' END AS state FROM orders.coupons c WHERE c.promotion_id IS NOT NULL) x GROUP BY promotion_id`)
	})
}
