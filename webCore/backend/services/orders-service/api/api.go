// Package api implementa los pedidos y el cobro por QR en el local.
package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
	"localidad/backend/shared/sse"
)

type API struct {
	db         *db.DB
	tokens     *auth.Tokens
	hub        *sse.Hub
	catalogURL string
	// Confirma de quién es una reserva y a qué hora.
	reservationsURL string
	// Dice qué cupones valen hoy.
	promosURL string
	client    *http.Client
}

func New(d *db.DB, t *auth.Tokens, h *sse.Hub, catalogURL, reservationsURL, promosURL string) *API {
	return &API{d, t, h, catalogURL, reservationsURL, promosURL, &http.Client{Timeout: 5 * time.Second}}
}

func CustomerTopic(tenantID, customerID string) string { return tenantID + "/" + customerID }

func (a *API) Routes(r chi.Router) {
	// Solo entre servicios: el gateway no publica /internal.
	r.Method("GET", "/internal/tenants/{tenant}/customers/{customer}/paid", httpx.Handler(a.paidByCustomer))
	r.Method("DELETE", "/internal/customers/{customer}", httpx.Handler(a.forgetCustomer))

	r.Method("GET", "/api/public/ratings", httpx.Handler(a.publicRatings))
	r.Method("GET", "/api/public/cards/{code}", httpx.Handler(a.publicCard))
	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("GET", "/api/me/orders", httpx.Handler(a.network))
	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("GET", "/api/me/ratings", httpx.Handler(a.networkRatings))
	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("GET", "/api/me/coupons", httpx.Handler(a.networkCoupons))
	r.With(a.tokens.Authenticate, auth.RequireRole(auth.Customer)).Method("POST", "/api/me/cards/{code}", httpx.Handler(a.claimCard))
	// Las tandas de la agencia no son de un negocio.
	r.Route("/api/coupon-batches", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireRole(auth.Superadmin))
		a.batchRoutes(r)
	})
	r.Route("/api/orders", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		people := auth.RequireRole(auth.Customer, auth.TenantStaff, auth.TenantAdmin, auth.Superadmin)
		r.With(people).Get("/stream", a.stream)
		// La cocina prepara; atender y cobrar es de despacho y de salón. Recepción solo mira.
		serve := auth.RequireJob(auth.Dispatch, auth.Floor)
		// La caja y los descuentos mueven dinero sin un plato de por medio.
		cashier := auth.RequireJob(auth.Dispatch)
		r.With(people, serve).Method("POST", "/", httpx.Handler(a.create))
		r.Method("GET", "/settings", httpx.Handler(a.getSettings))
		r.Method("GET", "/tables", httpx.Handler(a.tablesInUse))
		r.Method("GET", "/ratings", httpx.Handler(a.ratings))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer))
			r.Method("GET", "/mine", httpx.Handler(a.mine))
			r.Method("GET", "/mine/ratings", httpx.Handler(a.myRatings))
			r.Method("PUT", "/mine/ratings", httpx.Handler(a.rate))
			r.Method("POST", "/mine/{id}/cancel", httpx.Handler(a.cancelMine))
			r.Method("POST", "/mine/{id}/call", httpx.Handler(a.callStaff))
			r.Method("GET", "/mine/{id}/table", httpx.Handler(a.sharedTable))
			r.Method("POST", "/mine/claim", httpx.Handler(a.claimOrders))
			r.Method("GET", "/coupons/mine", httpx.Handler(a.myCoupons))
			r.Method("POST", "/coupons/mine", httpx.Handler(a.claimCoupon))
			r.Method("GET", "/mine/{id}/payment-qr", httpx.Handler(a.customerQR))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireStaff)
			r.Method("GET", "/", httpx.Handler(a.list))
			r.With(cashier).Method("GET", "/log", httpx.Handler(a.orderLog))
			r.With(serve).Method("PUT", "/{id}/status", httpx.Handler(a.setStatus))
			r.With(auth.RequireJob(auth.Dispatch, auth.Floor, auth.Kitchen)).Method("PUT", "/{id}/kitchen", httpx.Handler(a.setKitchen))
			r.With(serve).Method("PUT", "/{id}/items", httpx.Handler(a.editItems))
			r.With(serve).Method("PUT", "/{id}/invoice", httpx.Handler(a.setInvoice))
			r.With(serve).Method("PUT", "/{id}/attend", httpx.Handler(a.attend))
			r.With(cashier).Method("POST", "/discount", httpx.Handler(a.setDiscount))
			r.With(cashier).Method("PUT", "/{id}/payment", httpx.Handler(a.fixPayment))
			// Un cupón ya dice cuánto vale: lo aplica quien atiende, sin esperar a la caja.
			r.With(serve).Method("POST", "/coupons/apply", httpx.Handler(a.applyCoupon))
			r.With(serve).Method("POST", "/coupons/remove", httpx.Handler(a.removeCoupon))
			welcome := auth.RequireJob(auth.Dispatch, auth.Floor, auth.Reception)
			r.With(welcome).Method("GET", "/coupons", httpx.Handler(a.customerCoupons))
			r.With(welcome).Method("POST", "/coupons/give", httpx.Handler(a.giveCoupon))
			r.With(welcome).Method("GET", "/coupons/cards/{code}", httpx.Handler(a.staffCard))
			r.With(serve).Method("POST", "/charge", httpx.Handler(a.charge))
			r.With(serve).Method("POST", "/move", httpx.Handler(a.move))
			// Recepción también ve quién se va, y es quien sienta al siguiente.
			r.With(welcome).Method("POST", "/left", httpx.Handler(a.leaveTable))
			r.With(cashier).Method("GET", "/cash", httpx.Handler(a.cash))
			r.With(cashier).Method("POST", "/cash/open", httpx.Handler(a.openCash))
			r.With(cashier).Method("POST", "/cash/movements", httpx.Handler(a.moveCash))
			r.With(cashier).Method("POST", "/cash/close", httpx.Handler(a.closeCash))
			r.With(serve).Method("GET", "/payment-qr", httpx.Handler(a.managerQR))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("PUT", "/payment-qr", httpx.Handler(a.uploadQR))
			r.Method("PUT", "/settings", httpx.Handler(a.putSettings))
			r.Method("GET", "/summary", httpx.Handler(a.summary))
			r.Method("GET", "/day", httpx.Handler(a.day))
			r.Method("GET", "/reviews", httpx.Handler(a.reviews))
			r.Method("GET", "/coupons/summary", httpx.Handler(a.couponSummary))
			r.Route("/coupons/batches", a.batchRoutes)
			r.Method("GET", "/cash/history", httpx.Handler(a.cashHistory))
		})
	})
}

func (a *API) batchRoutes(r chi.Router) {
	r.Method("GET", "/", httpx.Handler(a.listBatches))
	r.Method("POST", "/", httpx.Handler(a.createBatch))
	r.Method("GET", "/{id}/cards", httpx.Handler(a.batchCards))
	r.Method("POST", "/{id}/cancel", httpx.Handler(a.cancelBatch))
}

type Item struct {
	ID        int64    `json:"item_id"`
	ProductID string   `json:"product_id"`
	Name      string   `json:"name"`
	UnitPrice float64  `json:"unit_price"` // con el valor de las opciones
	Quantity  int      `json:"quantity"`
	Options   []Chosen `json:"options"`
	Note      string   `json:"note"`
}

type Chosen struct {
	Group  string  `json:"group"`
	Choice string  `json:"choice"`
	Price  float64 `json:"price"`
}

type Order struct {
	ID            string    `json:"order_id" db:"order_id"`
	Number        int       `json:"order_number" db:"order_number"`
	CustomerName  string    `json:"customer_name" db:"customer_name"`
	CustomerPhone string    `json:"customer_phone" db:"customer_phone"`
	Status        string    `json:"status" db:"status"`
	Total         float64   `json:"total" db:"total"`
	Currency      string    `json:"currency" db:"currency"`
	Notes         string    `json:"notes" db:"notes"`
	CreatedAt     time.Time `json:"created_at" db:"created_at"`
	Items         []Item    `json:"items" db:"items"`

	Mode          string  `json:"mode" db:"mode"`
	TableLabel    *string `json:"table_label" db:"table_label"`
	KitchenStatus string  `json:"kitchen_status" db:"kitchen_status"`
	PaymentMethod *string `json:"payment_method" db:"payment_method"`
	// Cuánto por cada forma, solo si payment_method es mixed.
	PaySplit    map[string]float64 `json:"pay_split" db:"pay_split"`
	ConfirmedAt *time.Time         `json:"confirmed_at" db:"confirmed_at"`
	ReadyBy     *time.Time         `json:"ready_by" db:"ready_by"`
	ReadyAt     *time.Time         `json:"ready_at" db:"ready_at"`
	PaidAt      *time.Time         `json:"paid_at" db:"paid_at"`

	// null es el local principal. El nombre queda como era al pedir.
	LocationID   *string `json:"location_id" db:"location_id"`
	LocationName string  `json:"location_name" db:"location_name"`
	// Solo si se pidió para servirse en una reserva: la hora de esa reserva.
	ReservationID *string    `json:"reservation_id" db:"reservation_id"`
	ScheduledFor  *time.Time `json:"scheduled_for" db:"scheduled_for"`

	// Total ya lo tiene restado.
	Discount       float64  `json:"discount" db:"discount"`
	DiscountReason string   `json:"discount_reason" db:"discount_reason"`
	Coupon         *string  `json:"coupon" db:"coupon"`
	CancelReason   string   `json:"cancel_reason" db:"cancel_reason"`
	Invoice        *Invoice `json:"invoice" db:"invoice"` // null es consumidor final

	// El cliente llama desde su celular: waiter o bill.
	Call     *string    `json:"call" db:"call"`
	CalledAt *time.Time `json:"called_at" db:"called_at"`
	// FromApp dice si alguien lo sigue desde su celular. Sin eso, no hay a quién mostrarle el QR.
	FromApp bool `json:"from_app" db:"from_app"`
	// Pidió con solo su nombre, sin cuenta.
	IsGuest bool `json:"is_guest" db:"is_guest"`
	// Cómo quieren la cuenta: together o each. null si no la han pedido.
	BillMode *string `json:"bill_mode" db:"bill_mode"`
	// La clave con la que se envió: quien se quedó sin respuesta reconoce así su pedido.
	RequestKey *string `json:"request_key" db:"request_key"`

	// El descuento viene de un cupón.
	CouponApplied bool `json:"coupon_applied" db:"coupon_applied"`
	// Nombre de quien lo tomó, lo preparó y lo despachó. Vacío si no se sabe.
	ServedBy     string `json:"served_by" db:"served_by"`
	CookedBy     string `json:"cooked_by" db:"cooked_by"`
	DispatchedBy string `json:"dispatched_by" db:"dispatched_by"`

	DeliveredAt *time.Time `json:"delivered_at" db:"delivered_at"`
	// Ya pagó y ya le sirvieron, pero nadie ha dicho que dejó la mesa.
	StillSeated bool `json:"still_seated" db:"still_seated"`
}

const cols = `order_id::text, order_number, customer_name, customer_phone, status, total::float8 AS total, currency::text,
	notes, created_at, mode, table_label, kitchen_status, payment_method, pay_split, confirmed_at, ready_by, ready_at, paid_at,
	location_id::text, location_name, reservation_id::text, scheduled_for,
	discount::float8 AS discount, discount_reason, coupon, cancel_reason, invoice, call, called_at, customer_id IS NOT NULL AS from_app, is_guest, bill_mode, request_key::text,
	coupon_id IS NOT NULL AS coupon_applied, served_by, cooked_by, dispatched_by,
	delivered_at, ` + stillSeated + ` AS still_seated,
	(SELECT coalesce(jsonb_agg(jsonb_build_object('item_id', i.item_id, 'product_id', i.product_id, 'name', i.name,
	'unit_price', i.unit_price, 'quantity', i.quantity, 'options', i.options, 'note', i.note) ORDER BY i.item_id), '[]')
	FROM orders.order_items i WHERE i.order_id = orders.order_id) AS items`

func (a *API) scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	return db.Scope{TenantID: auth.Tenant(r), Actor: actor(c), Places: c.Places}
}

type product struct {
	ID       string   `json:"product_id"`
	Name     string   `json:"name"`
	Price    *float64 `json:"price"`
	Currency string   `json:"currency"`
	Options  []option `json:"options"`
}

type option struct {
	Name     string `json:"name"`
	Required bool   `json:"required"`
	Max      int    `json:"max"`
	Choices  []struct {
		Name  string  `json:"name"`
		Price float64 `json:"price"`
	} `json:"choices"`
}

type choice struct {
	Group  string `json:"group"`
	Choice string `json:"choice"`
}

// Solo de quien pide por teléfono y lo anota el equipo: así se le puede escribir.
var phoneRe = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)

func toCents(v float64) int64 { return int64(math.Round(v * 100)) }

// choose comprueba lo elegido contra la carta y devuelve el precio de una unidad
// en centavos, para no arrastrar errores de redondeo.
func (p product) choose(picked []choice) ([]Chosen, int64, error) {
	if p.Price == nil {
		return nil, 0, httpx.NewError(http.StatusConflict, "product_unavailable", p.Name+" no tiene precio publicado. Consúltalo con el negocio.")
	}
	total, out, used := toCents(*p.Price), []Chosen{}, map[choice]bool{}
	for _, o := range p.Options {
		count := 0
		for _, c := range o.Choices {
			key := choice{o.Name, c.Name}
			if slices.Contains(picked, key) {
				count++
				used[key] = true
				total += toCents(c.Price)
				out = append(out, Chosen{o.Name, c.Name, c.Price})
			}
		}
		if count > max(o.Max, 1) || (o.Required && count == 0) {
			return nil, 0, httpx.Invalid("Revisa las opciones de " + p.Name + ": " + o.Name + ".")
		}
	}
	if len(used) != len(picked) {
		return nil, 0, httpx.NewError(http.StatusConflict, "product_unavailable", "Las opciones de "+p.Name+" cambiaron. Elígelas otra vez.")
	}
	return out, total, nil
}

// ask consulta a otro servicio con el mismo token y la misma traza del cliente.
func (a *API) ask(r *http.Request, address string, out any) error {
	unavailable := httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "No pudimos revisar tu pedido. Intenta de nuevo.")
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, address, nil)
	if err != nil {
		return err
	}
	for _, h := range []string{"Authorization", httpx.TenantHeader, httpx.TraceHeader} {
		req.Header.Set(h, r.Header.Get(h))
	}
	res, err := a.client.Do(req)
	if err != nil {
		return unavailable
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(out) != nil {
		return unavailable
	}
	return nil
}

type reservation struct {
	ID          string    `json:"reservation_id"`
	Status      string    `json:"status"`
	ReservedFor time.Time `json:"reserved_for"`
	EndsAt      time.Time `json:"ends_at"`
	TableLabel  *string   `json:"table_label"`
	LocationID  *string   `json:"location_id"`
}

// reservation busca una reserva vigente entre las del propio cliente.
func (a *API) reservation(r *http.Request, id string) (reservation, error) {
	var mine []reservation
	if err := a.ask(r, a.reservationsURL+"/api/reservations/mine", &mine); err != nil {
		return reservation{}, err
	}
	for _, m := range mine {
		if m.ID == id && slices.Contains([]string{"pending", "confirmed", "seated"}, m.Status) && m.EndsAt.After(time.Now()) {
			return m, nil
		}
	}
	return reservation{}, httpx.NewError(http.StatusConflict, "reservation_unavailable", "Esa reserva ya no está vigente. Elige otra o reserva de nuevo.")
}

// products lee la carta de un local. Los precios salen siempre de aquí, nunca de lo que
// envía el navegador.
func (a *API) products(r *http.Request, place *string) (map[string]product, error) {
	var menu []struct {
		Products []product `json:"products"`
	}
	at := ""
	if place != nil {
		at = "?location=" + url.QueryEscape(*place)
	}
	if err := a.ask(r, a.catalogURL+"/api/catalog/menu"+at, &menu); err != nil {
		return nil, err
	}
	out := map[string]product{}
	for _, c := range menu {
		for _, p := range c.Products {
			out[p.ID] = p
		}
	}
	return out, nil
}

const (
	maxOpenOrders = 3
	// Sin cuenta cualquiera puede escribir el número de una mesa: una broma no llena la cocina.
	maxGuestsWaiting = 15
)

// sent busca un pedido que ya llegó con esa clave. Quien envió pudo quedarse sin internet antes
// de la respuesta: al repetirlo recibe el mismo, y no otro. La clave de otra persona no sirve.
func sent(ctx context.Context, tx pgx.Tx, key, customer *string) (*Order, error) {
	if key == nil {
		return nil, nil
	}
	o, err := db.One[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE request_key = $1::uuid AND customer_id IS NOT DISTINCT FROM $2::uuid`, key, customer)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &o, err
}

type wanted struct {
	ProductID string   `json:"product_id"`
	Quantity  int      `json:"quantity"`
	Options   []choice `json:"options"`
	Note      string   `json:"note"`
}

// sameOrder dice si lo repetido es lo mismo que ya llegó. Si cambiaron los platos entre un intento
// y otro, contestar "listo" dejaría a la cocina sin enterarse.
func sameOrder(o *Order, items []wanted) error {
	left := map[string]int{}
	for _, i := range o.Items {
		left[i.ProductID] += i.Quantity
	}
	for _, i := range items {
		left[strings.ToLower(i.ProductID)] -= i.Quantity
	}
	for _, n := range left {
		if n != 0 {
			return conflict("already_sent", fmt.Sprintf("El pedido %d ya había llegado, con otros platos. Revísalo y deja aquí solo lo que falta.", o.Number))
		}
	}
	return nil
}

func (a *API) create(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		RequestKey    *string  `json:"request_key"`
		Notes         string   `json:"notes"`
		Mode          string   `json:"mode"`
		TableLabel    *string  `json:"table_label"`
		CustomerName  string   `json:"customer_name"`
		CustomerPhone string   `json:"customer_phone"`
		LocationID    *string  `json:"location_id"`
		ReservationID *string  `json:"reservation_id"`
		Coupon        *string  `json:"coupon"`
		Invoice       *Invoice `json:"invoice"`
		Items         []wanted `json:"items"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Items) == 0 || len(in.Items) > 50 || len(in.Notes) > 500 {
		return httpx.Invalid("El pedido debe tener entre 1 y 50 productos, y notas de hasta 500 caracteres.")
	}
	if in.Mode == "" {
		in.Mode = "pickup"
	}
	if err := cleanCoupon(&in.Coupon); err != nil {
		return err
	}
	if err := in.Invoice.validate(); err != nil {
		return err
	}
	if in.TableLabel != nil {
		if t := strings.TrimSpace(*in.TableLabel); t == "" || in.Mode != "dine_in" {
			in.TableLabel = nil
		} else if in.TableLabel = &t; len(t) > 20 {
			return httpx.Invalid("El nombre de la mesa admite hasta 20 caracteres.")
		}
	}
	c := auth.From(r.Context())
	customerID, name, phone, status := &c.Subject, c.Name, c.Phone, "pending"
	if c.Role != auth.Customer {
		customerID = nil
	}
	// Antes de mirar la carta: lo que ya se recibió pudo agotarse justo después.
	if in.RequestKey != nil {
		var before *Order
		if err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
			before, err = sent(r.Context(), tx, in.RequestKey, customerID)
			return err
		}); err != nil {
			return err
		}
		if before != nil {
			if err := sameOrder(before, in.Items); err != nil {
				return err
			}
			httpx.JSON(w, http.StatusCreated, before)
			return nil
		}
	}
	if c.Guest && (in.Mode != "dine_in" || in.TableLabel == nil || in.ReservationID != nil) {
		return httpx.NewError(http.StatusForbidden, "account_required", "Sin cuenta se pide desde la mesa. Escanea el código de tu mesa, o entra con tu cuenta.")
	}
	// Con una reserva, el local, la mesa y la hora son los de ella.
	var scheduled *time.Time
	if in.ReservationID != nil {
		if c.Role != auth.Customer {
			return httpx.Invalid("Solo el cliente une su pedido a su reserva.")
		}
		booked, err := a.reservation(r, *in.ReservationID)
		if err != nil {
			return err
		}
		in.Mode, in.LocationID, in.TableLabel, scheduled = "dine_in", booked.LocationID, booked.TableLabel, &booked.ReservedFor
	}
	menu, err := a.products(r, in.LocationID)
	if err != nil {
		return err
	}
	for _, it := range in.Items {
		if _, ok := menu[it.ProductID]; !ok {
			return httpx.NewError(http.StatusConflict, "product_unavailable", "Algo de tu pedido ya no está en la carta de este local. Revísalo antes de enviar.")
		}
	}
	var cents int64
	var ids, names, options, notes []string
	var prices []float64
	var quantities []int32
	currency := "USD"
	for _, it := range in.Items {
		p := menu[it.ProductID]
		if it.Quantity < 1 || it.Quantity > 99 || len(it.Note) > 200 {
			return httpx.Invalid("La cantidad de cada producto debe estar entre 1 y 99, y su nota admite 200 caracteres.")
		}
		chosen, unit, err := p.choose(it.Options)
		if err != nil {
			return err
		}
		raw, err := json.Marshal(chosen)
		if err != nil {
			return err
		}
		cents += unit * int64(it.Quantity)
		ids, names = append(ids, p.ID), append(names, p.Name)
		options, notes = append(options, string(raw)), append(notes, strings.TrimSpace(it.Note))
		prices, quantities = append(prices, float64(unit)/100), append(quantities, int32(it.Quantity))
		currency = p.Currency
	}

	if c.Role != auth.Customer {
		// Lo anota el equipo en el local: nace confirmado y pasa a la cocina.
		name, phone, status = strings.TrimSpace(in.CustomerName), strings.TrimSpace(in.CustomerPhone), "confirmed"
		if phone != "" && !phoneRe.MatchString(phone) {
			return httpx.Invalid("Revisa el celular: le falta o le sobra un número.")
		}
		if name == "" {
			name = "Cliente en el local"
		}
		if len(name) > 120 {
			return httpx.Invalid("El nombre admite hasta 120 caracteres.")
		}
	}
	var out Order
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx := r.Context()
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('orders:' || $1::text, 0))`, auth.Tenant(r)); err != nil {
			return err
		}
		// El primer envío pudo terminar mientras este esperaba su turno.
		if before, err := sent(ctx, tx, in.RequestKey, customerID); err != nil {
			return err
		} else if before != nil {
			out = *before
			return sameOrder(before, in.Items)
		}
		var open, number int
		s, err := loadSettings(ctx, tx)
		if err != nil {
			return err
		}
		if (in.Mode == "dine_in" && !s.DineIn) || (in.Mode == "pickup" && !s.Pickup) {
			return httpx.NewError(http.StatusConflict, "mode_unavailable", "El negocio no acepta esa forma de pedir por ahora.")
		}
		if c.Guest && !s.Guests {
			return httpx.NewError(http.StatusForbidden, "account_required", "Aquí se pide con una cuenta. Entra o crea la tuya.")
		}
		if err := tx.QueryRow(ctx, `SELECT (count(*) FILTER (WHERE customer_id = $1 AND status IN ('pending', 'confirmed', 'payment')))::int,
			orders.next_number($2) FROM orders.orders`, customerID, auth.Tenant(r)).Scan(&open, &number); err != nil {
			return err
		}
		if open >= maxOpenOrders {
			return httpx.NewError(http.StatusConflict, "too_many_orders", "Ya tienes 3 pedidos en curso en este negocio.")
		}
		if c.Guest {
			var waiting int
			if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM orders.orders WHERE is_guest AND status = 'pending' AND table_label = $1
				AND location_id IS NOT DISTINCT FROM $2::uuid AND created_at > now() - interval '8 hours'`, in.TableLabel, in.LocationID).Scan(&waiting); err != nil {
				return err
			}
			if waiting >= maxGuestsWaiting {
				return httpx.NewError(http.StatusConflict, "too_many_orders", "Esta mesa tiene varios pedidos por confirmar. Avisa al mesero.")
			}
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO orders.orders
			(tenant_id, order_number, customer_id, customer_name, customer_phone, total, currency, notes, mode, table_label, status, confirmed_at, ready_by,
			location_id, reservation_id, scheduled_for, coupon, invoice, is_guest, request_key)
			VALUES ($1, $2, $3, $4, $5, $6::float8, $7, $8, $9, $10, $11,
				CASE WHEN $11 = 'confirmed' THEN now() END, CASE WHEN $11 = 'confirmed' THEN now() + make_interval(mins => $12) END, $13, $14, $15, $16, $17, $18, $19)
			RETURNING order_id::text`,
			auth.Tenant(r), number, customerID, name, phone, float64(cents)/100, currency, in.Notes,
			in.Mode, in.TableLabel, status, s.PrepMinutes, in.LocationID, in.ReservationID, scheduled, in.Coupon, in.Invoice, c.Guest, in.RequestKey).Scan(&id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity, options, note)
			SELECT $1, $2::uuid, p::uuid, n, u, q, o::jsonb, m
			FROM unnest($3::text[], $4::text[], $5::float8[], $6::int[], $7::text[], $8::text[]) WITH ORDINALITY AS t(p, n, u, q, o, m, i) ORDER BY i`,
			auth.Tenant(r), id, ids, names, prices, quantities, options, notes); err != nil {
			return err
		}
		out, err = db.One[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE order_id = $1`, id)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusCreated, out)
	return nil
}

func (a *API) query(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	var out []Order
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[Order](r.Context(), tx, sql, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) mine(w http.ResponseWriter, r *http.Request) error {
	return a.query(w, r, `SELECT `+cols+` FROM orders.orders WHERE customer_id = $1 ORDER BY created_at DESC LIMIT 30`,
		auth.From(r.Context()).Subject)
}

// list devuelve primero los pedidos en curso y después los cerrados recientes. Con
// ?customer=, lo que hay que atender de esa persona: en curso, o pagado y sin entregar.
func (a *API) list(w http.ResponseWriter, r *http.Request) error {
	if who := r.URL.Query().Get("customer"); who != "" {
		return a.query(w, r, `SELECT `+cols+` FROM orders.orders WHERE customer_id = $1
			AND (status IN ('pending', 'confirmed', 'payment')
				OR (status = 'paid' AND kitchen_status <> 'delivered' AND paid_at > now() - interval '1 day'))
			ORDER BY created_at LIMIT 10`, who)
	}
	return a.query(w, r, `SELECT `+cols+` FROM orders.orders
		ORDER BY status IN ('paid', 'cancelled'), created_at DESC LIMIT 200`)
}

// cancelMine solo cancela lo que el negocio no ha confirmado. Si justo lo confirmó, dice qué
// hacer; si ya estaba cancelado, no es un error.
func (a *API) cancelMine(w http.ResponseWriter, r *http.Request) error {
	id, me := chi.URLParam(r, "id"), auth.From(r.Context()).Subject
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out Order, err error) {
		if out, err = db.One[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE order_id = $1 AND customer_id = $2 FOR UPDATE`, id, me); err != nil {
			return out, err
		}
		switch out.Status {
		case "cancelled":
			return out, nil
		case "pending":
			return db.One[Order](ctx, tx, `UPDATE orders.orders SET status = 'cancelled' WHERE order_id = $1 RETURNING `+cols, id)
		}
		return out, conflict("order_confirmed", "El negocio ya confirmó tu pedido. Para cancelarlo, avísales.")
	})
}

func (a *API) setStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status        string  `json:"status"`
		PaymentMethod *string `json:"payment_method"`
		CancelReason  string  `json:"cancel_reason"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.PaymentMethod != nil && !slices.Contains(payWays, *in.PaymentMethod) {
		return httpx.Invalid("Elige cómo paga: efectivo, tarjeta, QR o transferencia.")
	}
	if in.CancelReason = strings.TrimSpace(in.CancelReason); utf8.RuneCountInString(in.CancelReason) > 200 {
		return httpx.Invalid("El motivo admite hasta 200 caracteres.")
	}
	if in.Status == "payment" {
		if _, _, err := a.loadQR(r, `SELECT qr_mime, qr_image FROM orders.payment_settings`); errors.Is(err, pgx.ErrNoRows) {
			return httpx.NewError(http.StatusConflict, "qr_missing", "Sube primero el QR de cobro del negocio.")
		} else if err != nil {
			return err
		}
	}
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out Order, err error) {
		heads, err := lock(ctx, tx, []string{id})
		if err != nil {
			return out, err
		}
		// Repetir un paso no es darlo: un segundo "pagado" cambiaría cómo se pagó.
		if o := heads[0]; o.Status == in.Status || o.Status == "paid" || o.Status == "cancelled" {
			return out, conflict("order_closed", fmt.Sprintf("El pedido %d ya cambió. Actualiza la pantalla.", o.Number))
		}
		// Cobrado después de mostrar el QR es un pago por QR, salvo que digan otra cosa.
		return db.One[Order](ctx, tx, `UPDATE orders.orders SET status = $2,
		payment_method = CASE WHEN $2 = 'paid' THEN coalesce($3, CASE WHEN status = 'payment' THEN 'qr' END) ELSE payment_method END,
		ready_by = CASE WHEN $2 = 'confirmed' AND status = 'pending' THEN greatest(scheduled_for, now() + make_interval(mins =>
			coalesce((SELECT prep_minutes FROM orders.settings), 20))) ELSE ready_by END,
		cancel_reason = CASE WHEN $2 = 'cancelled' THEN $4 ELSE cancel_reason END
		WHERE order_id = $1 RETURNING `+cols, id, in.Status, in.PaymentMethod, in.CancelReason)
	})
}

func (a *API) setKitchen(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		KitchenStatus string `json:"kitchen_status"`
		// Cómo lo veía quien lo tocó. Si otra persona ya lo movió, no se le pasa por encima.
		From string `json:"from"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	id := chi.URLParam(r, "id")
	return respond(a, w, r, a.scope(r), func(ctx context.Context, tx pgx.Tx) (out Order, err error) {
		if out, err = db.One[Order](ctx, tx, `SELECT `+cols+` FROM orders.orders WHERE order_id = $1 FOR UPDATE`, id); err != nil {
			return out, err
		}
		if in.From != "" && out.KitchenStatus != in.From {
			var who string
			if err := tx.QueryRow(ctx, `SELECT coalesce((SELECT actor FROM orders.order_log WHERE order_id = $1 AND step = $2
				ORDER BY log_id DESC LIMIT 1), '')`, id, out.KitchenStatus).Scan(&who); err != nil {
				return out, err
			}
			// Fue esta misma persona: se quedó sin respuesta y lo repite.
			if out.KitchenStatus == in.KitchenStatus && who == actor(auth.From(ctx)) {
				return out, nil
			}
			return out, conflict("already_moved", fmt.Sprintf("%s ya cambió el pedido %d. Así está ahora.", firstName(who), out.Number))
		}
		return db.One[Order](ctx, tx, `UPDATE orders.orders SET kitchen_status = $2 WHERE order_id = $1 RETURNING `+cols, id, in.KitchenStatus)
	})
}

func (a *API) update(w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	var out Order
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Order](r.Context(), tx, sql+` RETURNING `+cols, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

// ---- QR de cobro ----------------------------------------------------------------

const maxQR = 1 << 20

func (a *API) loadQR(r *http.Request, sql string, args ...any) (mime string, img []byte, err error) {
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), sql, args...).Scan(&mime, &img)
	})
	return mime, img, err
}

func writeQR(w http.ResponseWriter, mime string, img []byte) {
	w.Header().Set("Content-Type", mime)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "no-store")
	_, _ = w.Write(img)
}

func (a *API) managerQR(w http.ResponseWriter, r *http.Request) error {
	mime, img, err := a.loadQR(r, `SELECT qr_mime, qr_image FROM orders.payment_settings`)
	// No haberlo subido todavía es lo normal en un negocio nuevo, no un error.
	if errors.Is(err, pgx.ErrNoRows) {
		w.WriteHeader(http.StatusNoContent)
		return nil
	}
	if err != nil {
		return err
	}
	writeQR(w, mime, img)
	return nil
}

// customerQR solo responde si el pedido es del cliente y el negocio activó el cobro.
func (a *API) customerQR(w http.ResponseWriter, r *http.Request) error {
	mime, img, err := a.loadQR(r, `SELECT p.qr_mime, p.qr_image FROM orders.orders o JOIN orders.payment_settings p USING (tenant_id)
		WHERE o.order_id = $1 AND o.customer_id = $2 AND o.status = 'payment'`, chi.URLParam(r, "id"), auth.From(r.Context()).Subject)
	if err != nil {
		return err
	}
	writeQR(w, mime, img)
	return nil
}

func (a *API) uploadQR(w http.ResponseWriter, r *http.Request) error {
	img, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, maxQR))
	if err != nil {
		return httpx.NewError(http.StatusRequestEntityTooLarge, "too_large", "La imagen puede pesar hasta 1 MB.")
	}
	// El tipo se decide por el contenido, no por lo que declara el navegador.
	cfg, format, err := image.DecodeConfig(bytes.NewReader(img))
	if err != nil || cfg.Width < 100 || cfg.Height < 100 || cfg.Width > 5000 || cfg.Height > 5000 {
		return httpx.Invalid("Sube una imagen PNG o JPG de entre 100 y 5000 píxeles.")
	}
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		_, err := tx.Exec(r.Context(), `INSERT INTO orders.payment_settings (tenant_id, qr_image, qr_mime) VALUES ($1, $2, $3)
			ON CONFLICT (tenant_id) DO UPDATE SET qr_image = excluded.qr_image, qr_mime = excluded.qr_mime`,
			auth.Tenant(r), img, "image/"+format)
		return err
	})
	if err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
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
