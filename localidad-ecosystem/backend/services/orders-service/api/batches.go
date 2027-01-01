package api

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// ---- Tandas de cupones impresos ---------------------------------------------------------
//
// Una tanda son papeles con un código cada uno, y cada papel lleva ofertas de uno o varios
// negocios. La persona lo escanea y lo guarda en su cuenta, o lo entrega al pagar y lo lee el
// equipo. Cada oferta de un papel se gasta una sola vez.

const (
	maxCards   = 1000
	maxOffers  = 30
	maxCoupons = 5000
)

// batchScope: la agencia trabaja con todos los negocios; los demás, con el suyo.
func (a *API) batchScope(r *http.Request) db.Scope {
	if auth.Tenant(r) == "" {
		return db.Scope{Superadmin: true, Actor: actor(auth.From(r.Context()))}
	}
	return a.scope(r)
}

type offerInput struct {
	TenantID      string   `json:"tenant_id"`
	Kind          string   `json:"kind"`
	DiscountValue *float64 `json:"discount_value"`
	ProductIDs    []string `json:"product_ids"`
	ProductName   string   `json:"product_name"`
	Quantity      int      `json:"quantity"`
}

func (in *offerInput) validate(own string) error {
	in.ProductName = strings.TrimSpace(in.ProductName)
	if own != "" && in.TenantID != own {
		return httpx.NewError(http.StatusForbidden, "forbidden", "Solo puedes ofrecer lo de tu negocio.")
	}
	if !httpx.ValidTenantID(in.TenantID) {
		return httpx.Invalid("Elige el negocio de cada oferta.")
	}
	if (len(in.ProductIDs) == 0) != (in.ProductName == "") || len(in.ProductIDs) > 100 || utf8.RuneCountInString(in.ProductName) > 200 {
		return httpx.Invalid("Revisa el plato de la oferta.")
	}
	if in.Quantity < 1 || in.Quantity > maxCards {
		return httpx.Invalid("De cada oferta puede haber entre 1 y 1000 cupones.")
	}
	v := in.DiscountValue
	switch in.Kind {
	case "percentage":
		if v == nil || *v <= 0 || *v > 100 {
			return httpx.Invalid("El porcentaje debe estar entre 1 y 100.")
		}
	case "fixed_amount":
		if v == nil || *v < 0.01 || *v > 10_000 {
			return httpx.Invalid("El descuento debe ser mayor que cero.")
		}
	case "two_for_one":
		if in.DiscountValue = nil; in.ProductName == "" {
			return httpx.Invalid("Elige en qué plato es el 2 × 1.")
		}
	default:
		return httpx.Invalid("Elige el tipo de descuento.")
	}
	return nil
}

// dealCards reparte las ofertas en los papeles: cada una va a los que menos llevan, y ninguna se
// repite en el mismo. Devuelve qué ofertas lleva cada papel.
func dealCards(quantities []int, cards int) [][]int {
	out := make([][]int, cards)
	order := make([]int, len(quantities))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(a, b int) int { return quantities[b] - quantities[a] })
	for _, offer := range order {
		at := make([]int, cards)
		for i := range at {
			at[i] = i
		}
		slices.SortStableFunc(at, func(a, b int) int { return len(out[a]) - len(out[b]) })
		for _, c := range at[:quantities[offer]] {
			out[c] = append(out[c], offer)
		}
	}
	for _, c := range out {
		slices.Sort(c)
	}
	return out
}

const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

func newCode() (string, error) {
	b := make([]byte, 10)
	for i := range b {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(alphabet))))
		if err != nil {
			return "", err
		}
		b[i] = alphabet[n.Int64()]
	}
	return string(b), nil
}

// cleanCode acepta el código como alguien lo escribe: con guion, espacios o minúsculas.
func cleanCode(s string) (string, error) {
	s = strings.ToUpper(strings.NewReplacer("-", "", " ", "").Replace(s))
	if len(s) != 10 || strings.Trim(s, alphabet) != "" {
		return "", httpx.NotFound("Ese código no es de un cupón. Revisa las letras y los números.")
	}
	return s, nil
}

func (a *API) createBatch(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Title  string       `json:"title"`
		EndsAt time.Time    `json:"ends_at"`
		Cards  int          `json:"cards"`
		Offers []offerInput `json:"offers"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	in.Title = strings.TrimSpace(in.Title)
	if n := utf8.RuneCountInString(in.Title); n < 1 || n > 80 {
		return httpx.Invalid("Ponle un nombre a la tanda, de hasta 80 letras.")
	}
	if !in.EndsAt.After(time.Now()) {
		return httpx.Invalid("Elige hasta cuándo valen: una fecha que no haya pasado.")
	}
	if len(in.Offers) == 0 || len(in.Offers) > maxOffers {
		return httpx.Invalid("Agrega entre 1 y 30 ofertas.")
	}
	own, most, total := auth.Tenant(r), 0, 0
	quantities := make([]int, len(in.Offers))
	for i := range in.Offers {
		if err := in.Offers[i].validate(own); err != nil {
			return err
		}
		quantities[i] = in.Offers[i].Quantity
		most, total = max(most, quantities[i]), total+quantities[i]
	}
	if total > maxCoupons {
		return httpx.Invalid("Son más de 5000 cupones. Haz dos tandas.")
	}
	if in.Cards < most || in.Cards > min(total, maxCards) {
		return httpx.Invalid(fmt.Sprintf("Con estas ofertas pueden ser entre %d y %d papeles.", most, min(total, maxCards)))
	}
	var owner *string
	if own != "" {
		owner = &own
	}
	return respond(a, w, r, a.batchScope(r), func(ctx context.Context, tx pgx.Tx) (out batch, err error) {
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO orders.coupon_batches (tenant_id, title, ends_at, created_by) VALUES ($1, $2, $3, $4)
			RETURNING batch_id::text`, owner, in.Title, in.EndsAt, actor(auth.From(ctx))).Scan(&id); err != nil {
			return out, err
		}
		offers := make([]string, len(in.Offers))
		for i, o := range in.Offers {
			d := deal{o.Kind, o.DiscountValue, o.ProductIDs, o.ProductName, true}
			if d.ProductIDs == nil {
				d.ProductIDs = []string{}
			}
			if err := tx.QueryRow(ctx, `INSERT INTO orders.coupon_offers
				(batch_id, tenant_id, position, title, kind, discount_value, product_ids, product_name, quantity)
				VALUES ($1, $2, $3, $4, $5, $6::float8, $7::text[]::uuid[], $8, $9) RETURNING offer_id::text`,
				id, o.TenantID, i, d.title(), d.Kind, d.DiscountValue, d.ProductIDs, d.ProductName, o.Quantity).Scan(&offers[i]); err != nil {
				return out, err
			}
		}
		codes, numbers := make([]string, in.Cards), make([]int32, in.Cards)
		var at []int32
		var which, whose []string
		for c, has := range dealCards(quantities, in.Cards) {
			if codes[c], err = newCode(); err != nil {
				return out, err
			}
			numbers[c] = int32(c + 1)
			for _, o := range has {
				at, which, whose = append(at, numbers[c]), append(which, offers[o]), append(whose, in.Offers[o].TenantID)
			}
		}
		if _, err := tx.Exec(ctx, `INSERT INTO orders.coupon_cards (batch_id, tenant_id, number, code)
			SELECT $1, $2, n, c FROM unnest($3::int[], $4::text[]) AS t (n, c)`, id, owner, numbers, codes); err != nil {
			return out, err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO orders.card_offers (card_id, offer_id, tenant_id)
			SELECT c.card_id, t.o::uuid, t.w FROM unnest($2::int[], $3::text[], $4::text[]) AS t (n, o, w)
			JOIN orders.coupon_cards c ON c.batch_id = $1 AND c.number = t.n`, id, at, which, whose); err != nil {
			return out, err
		}
		return loadBatch(ctx, tx, id)
	})
}

type batchOffer struct {
	ID       string `json:"offer_id" db:"offer_id"`
	BatchID  string `json:"-" db:"batch_id"`
	TenantID string `json:"tenant_id" db:"tenant_id"`
	Title    string `json:"title" db:"title"`
	deal
	Quantity int `json:"quantity" db:"quantity"`
	// Guardados en una cuenta, y ya descontados en un pedido pagado.
	Claimed int `json:"claimed" db:"claimed"`
	Used    int `json:"used" db:"used"`
}

const batchOfferSQL = `SELECT f.offer_id::text, f.batch_id::text, f.tenant_id::text, f.title, f.kind, f.discount_value::float8 AS discount_value,
	f.product_ids::text[] AS product_ids, f.product_name, true AS one_unit, f.quantity,
	(SELECT count(*)::int FROM orders.coupons c WHERE c.offer_id = f.offer_id AND c.customer_id IS NOT NULL) AS claimed,
	(SELECT count(DISTINCT c.coupon_id)::int FROM orders.coupons c JOIN orders.orders o USING (coupon_id)
		WHERE c.offer_id = f.offer_id AND o.status = 'paid') AS used
	FROM orders.coupon_offers f `

type batch struct {
	ID        string    `json:"batch_id" db:"batch_id"`
	Title     string    `json:"title" db:"title"`
	EndsAt    time.Time `json:"ends_at" db:"ends_at"`
	CreatedAt time.Time `json:"created_at" db:"created_at"`
	Cancelled bool      `json:"cancelled" db:"cancelled"`
	// La hizo la agencia: el negocio ve cómo va lo suyo, pero no la imprime.
	Agency  bool         `json:"agency" db:"agency"`
	Cards   int          `json:"cards" db:"cards"`
	Claimed int          `json:"claimed" db:"claimed"`
	Offers  []batchOffer `json:"offers" db:"-"`
}

const batchSQL = `SELECT b.batch_id::text, b.title, b.ends_at, b.created_at, b.cancelled_at IS NOT NULL AS cancelled, b.tenant_id IS NULL AS agency,
	(SELECT count(*)::int FROM orders.coupon_cards c WHERE c.batch_id = b.batch_id) AS cards,
	(SELECT count(*)::int FROM orders.coupon_cards c WHERE c.batch_id = b.batch_id AND c.claimed_at IS NOT NULL) AS claimed
	FROM orders.coupon_batches b `

func withOffers(ctx context.Context, tx pgx.Tx, list []batch) ([]batch, error) {
	ids := make([]string, len(list))
	for i := range list {
		ids[i], list[i].Offers = list[i].ID, []batchOffer{}
	}
	offers, err := db.List[batchOffer](ctx, tx, batchOfferSQL+`WHERE f.batch_id = ANY($1::uuid[]) ORDER BY f.position`, ids)
	for _, o := range offers {
		i := slices.Index(ids, o.BatchID)
		list[i].Offers = append(list[i].Offers, o)
	}
	return list, err
}

func loadBatch(ctx context.Context, tx pgx.Tx, id string) (batch, error) {
	b, err := db.One[batch](ctx, tx, batchSQL+`WHERE b.batch_id = $1`, id)
	if err != nil {
		return b, err
	}
	list, err := withOffers(ctx, tx, []batch{b})
	return list[0], err
}

// listBatches: la agencia ve las suyas; un negocio, las suyas y las de la agencia donde participa.
func (a *API) listBatches(w http.ResponseWriter, r *http.Request) error {
	only := ""
	if auth.Tenant(r) == "" {
		only = `WHERE b.tenant_id IS NULL `
	}
	return respond(a, w, r, a.batchScope(r), func(ctx context.Context, tx pgx.Tx) ([]batch, error) {
		list, err := db.List[batch](ctx, tx, batchSQL+only+`ORDER BY b.created_at DESC LIMIT 100`)
		if err != nil {
			return nil, err
		}
		return withOffers(ctx, tx, list)
	})
}

type printedCard struct {
	Number   int      `json:"number" db:"number"`
	Code     string   `json:"code" db:"code"`
	OfferIDs []string `json:"offer_ids" db:"offer_ids"`
	Claimed  bool     `json:"claimed" db:"claimed"`
}

// batchCards son los papeles para imprimir. Un negocio no ve los de la agencia: con el código en la
// mano se guardan también las ofertas de los demás.
func (a *API) batchCards(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.batchScope(r), func(ctx context.Context, tx pgx.Tx) ([]printedCard, error) {
		out, err := db.List[printedCard](ctx, tx, `SELECT c.number, c.code, c.claimed_at IS NOT NULL AS claimed,
			(SELECT array_agg(co.offer_id::text) FROM orders.card_offers co WHERE co.card_id = c.card_id) AS offer_ids
			FROM orders.coupon_cards c WHERE c.batch_id = $1 ORDER BY c.number`, id)
		if err == nil && len(out) == 0 {
			return nil, pgx.ErrNoRows
		}
		return out, err
	})
}

// cancelBatch anula los papeles que nadie guardó. Lo que ya está en una cuenta sigue valiendo.
func (a *API) cancelBatch(w http.ResponseWriter, r *http.Request) error {
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.batchScope(r), func(ctx context.Context, tx pgx.Tx) (batch, error) {
		tag, err := tx.Exec(ctx, `UPDATE orders.coupon_batches SET cancelled_at = coalesce(cancelled_at, now()) WHERE batch_id = $1`, id)
		if err != nil {
			return batch{}, err
		}
		if tag.RowsAffected() == 0 {
			return batch{}, pgx.ErrNoRows
		}
		return loadBatch(ctx, tx, id)
	})
}

// ---- Un papel ----------------------------------------------------------------------------

type card struct {
	ID        string    `db:"card_id"`
	Code      string    `db:"code"`
	Title     string    `db:"title"`
	EndsAt    time.Time `db:"ends_at"`
	Cancelled bool      `db:"cancelled"`
	Claimed   bool      `db:"claimed"`
	ClaimedBy *string   `db:"claimed_by"`
}

// loadCard lee el papel y lo reserva: guardarlo y usarlo en la caja no se cruzan.
func loadCard(ctx context.Context, tx pgx.Tx, code string) (card, error) {
	// La base solo deja ver el código que se declara aquí.
	if _, err := tx.Exec(ctx, `SELECT set_config('app.card_code', $1, true), pg_advisory_xact_lock(hashtextextended('card:' || $1, 0))`, code); err != nil {
		return card{}, err
	}
	c, err := db.One[card](ctx, tx, `SELECT c.card_id::text, c.code, b.title, b.ends_at, b.cancelled_at IS NOT NULL AS cancelled,
		c.claimed_at IS NOT NULL AS claimed, c.claimed_by::text FROM orders.coupon_cards c JOIN orders.coupon_batches b USING (batch_id) WHERE c.code = $1`, code)
	if errors.Is(err, pgx.ErrNoRows) {
		err = httpx.NotFound("Ese cupón no existe. Revisa el código.")
	}
	return c, err
}

// state es free, claimed, cancelled o expired.
func (c card) state() string {
	switch {
	case c.Claimed:
		return "claimed"
	case c.Cancelled:
		return "cancelled"
	case !c.EndsAt.After(time.Now()):
		return "expired"
	}
	return "free"
}

// valid dice por qué ya no se puede guardar ni usar, o nil.
func (c card) valid() error {
	switch {
	case !c.EndsAt.After(time.Now()):
		return conflict("card_expired", "Este cupón ya venció.")
	case c.Cancelled:
		return conflict("card_cancelled", "Este cupón ya no vale.")
	}
	return nil
}

type cardOffer struct {
	OfferID  string `json:"offer_id" db:"offer_id"`
	TenantID string `json:"tenant_id" db:"tenant_id"`
	Title    string `json:"title" db:"title"`
	deal
	// Ya se descontó en un pedido.
	Used bool `json:"used" db:"used"`
}

func offersOn(ctx context.Context, tx pgx.Tx, card string) ([]cardOffer, error) {
	return db.List[cardOffer](ctx, tx, `SELECT f.offer_id::text, f.tenant_id::text, f.title, f.kind, f.discount_value::float8 AS discount_value,
		f.product_ids::text[] AS product_ids, f.product_name, true AS one_unit,
		EXISTS (SELECT 1 FROM orders.coupons c JOIN orders.orders o USING (coupon_id)
			WHERE c.card_id = co.card_id AND c.offer_id = co.offer_id AND o.status <> 'cancelled') AS used
		FROM orders.card_offers co JOIN orders.coupon_offers f USING (offer_id) WHERE co.card_id = $1 ORDER BY f.position`, card)
}

type cardOut struct {
	Code   string      `json:"code"`
	Title  string      `json:"title"`
	EndsAt time.Time   `json:"ends_at"`
	State  string      `json:"state"`
	Offers []cardOffer `json:"offers"`
}

func (a *API) viewCard(w http.ResponseWriter, r *http.Request, scope db.Scope) error {
	code, err := cleanCode(chi.URLParam(r, "code"))
	if err != nil {
		return err
	}
	return respond(a, w, r, scope, func(ctx context.Context, tx pgx.Tx) (cardOut, error) {
		c, err := loadCard(ctx, tx, code)
		if err != nil {
			return cardOut{}, err
		}
		offers, err := offersOn(ctx, tx, c.ID)
		return cardOut{c.Code, c.Title, c.EndsAt, c.state(), offers}, err
	})
}

// publicCard es lo que ve quien escanea el papel, antes de entrar a su cuenta. No dice de quién es.
func (a *API) publicCard(w http.ResponseWriter, r *http.Request) error {
	return a.viewCard(w, r, db.Scope{Superadmin: true})
}

// staffCard es lo que ve quien cobra: solo lo de su negocio.
func (a *API) staffCard(w http.ResponseWriter, r *http.Request) error {
	return a.viewCard(w, r, a.scope(r))
}

// claimCard guarda en la cuenta todas las ofertas del papel. Repetirlo no da más.
func (a *API) claimCard(w http.ResponseWriter, r *http.Request) error {
	me := auth.From(r.Context())
	if me.Guest {
		return auth.NeedsAccount()
	}
	code, err := cleanCode(chi.URLParam(r, "code"))
	if err != nil {
		return err
	}
	return respond(a, w, r, db.Scope{Superadmin: true}, func(ctx context.Context, tx pgx.Tx) ([]networkCoupon, error) {
		c, err := loadCard(ctx, tx, code)
		if err != nil {
			return nil, err
		}
		mine := func() ([]networkCoupon, error) {
			return db.List[networkCoupon](ctx, tx, `SELECT c.tenant_id::text, `+couponCols+couponFrom+`WHERE c.card_id = $1 AND c.customer_id = $2 ORDER BY f.position`, c.ID, me.Subject)
		}
		if c.Claimed {
			if c.ClaimedBy != nil && *c.ClaimedBy == me.Subject {
				return mine()
			}
			return nil, conflict("card_taken", "Este cupón ya está guardado en otra cuenta.")
		}
		if err := c.valid(); err != nil {
			return nil, err
		}
		// Lo que esta persona ya tiene de la misma tanda no se repite, y lo gastado en la caja no vuelve.
		tag, err := tx.Exec(ctx, `INSERT INTO orders.coupons (tenant_id, offer_id, card_id, code, title, customer_id, customer_name, expires_at)
			SELECT f.tenant_id, f.offer_id, $1, $2, f.title, $3, $4, $5 FROM orders.card_offers co JOIN orders.coupon_offers f USING (offer_id)
			WHERE co.card_id = $1 AND NOT EXISTS (SELECT 1 FROM orders.coupons h WHERE h.offer_id = f.offer_id AND h.customer_id = $3)
			ON CONFLICT (card_id, offer_id) WHERE card_id IS NOT NULL DO UPDATE SET customer_id = excluded.customer_id, customer_name = excluded.customer_name
				WHERE coupons.customer_id IS NULL AND NOT EXISTS (SELECT 1 FROM orders.orders o WHERE o.coupon_id = coupons.coupon_id AND o.status <> 'cancelled')`,
			c.ID, c.Code, me.Subject, me.Name, c.EndsAt)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() == 0 {
			var has bool
			if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders.card_offers co JOIN orders.coupons h USING (offer_id)
				WHERE co.card_id = $1 AND h.customer_id = $2)`, c.ID, me.Subject).Scan(&has); err != nil {
				return nil, err
			}
			if has {
				return nil, conflict("already_have", "Ya tienes estos cupones en tu cuenta. Regálale este papel a alguien.")
			}
			return nil, conflict("card_used", "Este cupón ya se usó.")
		}
		if _, err := tx.Exec(ctx, `UPDATE orders.coupon_cards SET claimed_by = $2, claimed_at = now() WHERE card_id = $1`, c.ID, me.Subject); err != nil {
			return nil, err
		}
		return mine()
	})
}

func offerDeal(ctx context.Context, tx pgx.Tx, offer string) (deal, error) {
	return db.One[deal](ctx, tx, `SELECT kind, discount_value::float8 AS discount_value, product_ids::text[] AS product_ids, product_name, true AS one_unit
		FROM orders.coupon_offers WHERE offer_id = $1`, offer)
}

// offerCoupon busca el cupón de una tanda para esa cuenta: el que la persona guardó o, si trae el
// papel, el del papel.
func offerCoupon(ctx context.Context, tx pgx.Tx, r *http.Request, offer string, paper *string, orders []string) (string, error) {
	var c card
	if paper != nil {
		code, err := cleanCode(*paper)
		if err != nil {
			return "", err
		}
		// Primero el papel y después los cupones, en el mismo orden que al guardarlo.
		if c, err = loadCard(ctx, tx, code); err != nil {
			return "", err
		}
	}
	people, ids, err := buyers(ctx, tx, orders)
	if err != nil {
		return "", err
	}
	var id string
	var free, alive bool
	err = tx.QueryRow(ctx, `SELECT c.coupon_id::text, `+unused+`, c.expires_at > now() FROM orders.coupons c
		WHERE c.offer_id = $1 AND c.customer_id = ANY($2::uuid[]) ORDER BY `+unused+` DESC LIMIT 1 FOR UPDATE OF c`, offer, ids).Scan(&id, &free, &alive)
	switch {
	case err != nil && !errors.Is(err, pgx.ErrNoRows):
		return "", err
	case err == nil && !alive:
		return "", conflict("card_expired", "Este cupón ya venció.")
	case err == nil && free:
		return id, nil
	case err == nil && len(people) == 1:
		return "", usedBy(people[0].Name)
	case paper == nil:
		return "", conflict("coupon_unavailable", "Nadie en esta cuenta tiene ese cupón.")
	}
	var on bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM orders.card_offers WHERE card_id = $1 AND offer_id = $2)`, c.ID, offer).Scan(&on); err != nil {
		return "", err
	}
	if !on {
		return "", httpx.NotFound("Ese papel no trae esta oferta.")
	}
	// Del papel puede haber quedado uno suelto: lo guardó alguien, o se puso en una cuenta y se quitó.
	err = tx.QueryRow(ctx, `SELECT c.coupon_id::text, `+unused+` FROM orders.coupons c WHERE c.card_id = $1 AND c.offer_id = $2 FOR UPDATE OF c`, c.ID, offer).Scan(&id, &free)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	if err == nil && !free {
		return "", conflict("card_used", "Este cupón ya se usó.")
	}
	if !c.EndsAt.After(time.Now()) {
		return "", conflict("card_expired", "Este cupón ya venció.")
	}
	if err == nil {
		return id, nil
	}
	if c.Claimed {
		return "", conflict("card_taken", "Este papel ya está guardado en una cuenta. Pídele su QR a la persona.")
	}
	if err := c.valid(); err != nil {
		return "", err
	}
	var customer *string
	name := ""
	if len(people) == 1 {
		customer, name = &people[0].ID, people[0].Name
	}
	err = tx.QueryRow(ctx, `INSERT INTO orders.coupons (tenant_id, offer_id, card_id, code, title, customer_id, customer_name, given_by, expires_at)
		SELECT f.tenant_id, f.offer_id, $2, $3, f.title, $4, $5, $6, $7 FROM orders.coupon_offers f WHERE f.offer_id = $1
		RETURNING coupon_id::text`, offer, c.ID, c.Code, customer, name, actor(auth.From(ctx)), c.EndsAt).Scan(&id)
	return id, err
}
