// Package api implementa los pedidos y el cobro por QR en el local.
package api

import (
	"bytes"
	"encoding/json"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"time"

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
	client     *http.Client
}

func New(d *db.DB, t *auth.Tokens, h *sse.Hub, catalogURL string) *API {
	return &API{d, t, h, catalogURL, &http.Client{Timeout: 5 * time.Second}}
}

func CustomerTopic(tenantID, customerID string) string { return tenantID + "/" + customerID }

func (a *API) Routes(r chi.Router) {
	r.Route("/api/orders", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.With(auth.RequireRole(auth.Customer, auth.TenantAdmin, auth.Superadmin)).Get("/stream", a.stream)
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireRole(auth.Customer))
			r.Method("POST", "/", httpx.Handler(a.create))
			r.Method("GET", "/mine", httpx.Handler(a.mine))
			r.Method("POST", "/mine/{id}/cancel", httpx.Handler(a.cancelMine))
			r.Method("GET", "/mine/{id}/payment-qr", httpx.Handler(a.customerQR))
		})
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("GET", "/", httpx.Handler(a.list))
			r.Method("PUT", "/{id}/status", httpx.Handler(a.setStatus))
			r.Method("GET", "/payment-qr", httpx.Handler(a.managerQR))
			r.Method("PUT", "/payment-qr", httpx.Handler(a.uploadQR))
		})
	})
}

type Item struct {
	ProductID string  `json:"product_id"`
	Name      string  `json:"name"`
	UnitPrice float64 `json:"unit_price"`
	Quantity  int     `json:"quantity"`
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
}

const cols = `order_id::text, order_number, customer_name, customer_phone, status, total::float8 AS total, currency::text,
	notes, created_at, (SELECT coalesce(jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', i.name,
	'unit_price', i.unit_price, 'quantity', i.quantity) ORDER BY i.name), '[]')
	FROM orders.order_items i WHERE i.order_id = orders.order_id) AS items`

func (a *API) scope(r *http.Request) db.Scope {
	return db.Scope{TenantID: auth.Tenant(r), Actor: auth.From(r.Context()).Subject}
}

type product struct {
	ID       string  `json:"product_id"`
	Name     string  `json:"name"`
	Price    float64 `json:"price"`
	Currency string  `json:"currency"`
}

// products consulta la carta con el mismo token y la misma traza del cliente.
// Los precios salen siempre de aquí, nunca de lo que envía el navegador.
func (a *API) products(r *http.Request) (map[string]product, error) {
	unavailable := httpx.NewError(http.StatusServiceUnavailable, "service_unavailable", "No pudimos consultar la carta. Intenta de nuevo.")
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, a.catalogURL+"/api/catalog/menu", nil)
	if err != nil {
		return nil, err
	}
	for _, h := range []string{"Authorization", httpx.TenantHeader, httpx.TraceHeader} {
		req.Header.Set(h, r.Header.Get(h))
	}
	res, err := a.client.Do(req)
	if err != nil {
		return nil, unavailable
	}
	defer res.Body.Close()
	var menu []struct {
		Products []product `json:"products"`
	}
	if res.StatusCode != http.StatusOK || json.NewDecoder(res.Body).Decode(&menu) != nil {
		return nil, unavailable
	}
	out := map[string]product{}
	for _, c := range menu {
		for _, p := range c.Products {
			out[p.ID] = p
		}
	}
	return out, nil
}

const maxOpenOrders = 3

func (a *API) create(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Notes string `json:"notes"`
		Items []struct {
			ProductID string `json:"product_id"`
			Quantity  int    `json:"quantity"`
		} `json:"items"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if len(in.Items) == 0 || len(in.Items) > 50 || len(in.Notes) > 500 {
		return httpx.Invalid("El pedido debe tener entre 1 y 50 productos, y notas de hasta 500 caracteres.")
	}
	menu, err := a.products(r)
	if err != nil {
		return err
	}
	// Se suma en centavos para no arrastrar errores de redondeo.
	var cents int64
	var ids, names []string
	var prices []float64
	var quantities []int32
	seen := map[string]bool{}
	currency := "USD"
	for _, it := range in.Items {
		p, ok := menu[it.ProductID]
		if !ok {
			return httpx.NewError(http.StatusConflict, "product_unavailable", "Un producto de tu pedido ya no está disponible. Revisa la carta.")
		}
		if seen[it.ProductID] || it.Quantity < 1 || it.Quantity > 99 {
			return httpx.Invalid("La cantidad de cada producto debe estar entre 1 y 99.")
		}
		seen[it.ProductID] = true
		cents += int64(p.Price*100+0.5) * int64(it.Quantity)
		ids, names = append(ids, p.ID), append(names, p.Name)
		prices, quantities = append(prices, p.Price), append(quantities, int32(it.Quantity))
		currency = p.Currency
	}

	c := auth.From(r.Context())
	var out Order
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx := r.Context()
		if err := db.RequireNotBlocked(ctx, tx, c.Subject); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('orders:' || $1::text, 0))`, auth.Tenant(r)); err != nil {
			return err
		}
		var open, number int
		if err := tx.QueryRow(ctx, `SELECT (count(*) FILTER (WHERE customer_id = $1 AND status IN ('pending', 'confirmed', 'payment')))::int,
			coalesce(max(order_number), 0) + 1 FROM orders.orders`, c.Subject).Scan(&open, &number); err != nil {
			return err
		}
		if open >= maxOpenOrders {
			return httpx.NewError(http.StatusConflict, "too_many_orders", "Ya tienes 3 pedidos en curso en este negocio.")
		}
		var id string
		if err := tx.QueryRow(ctx, `INSERT INTO orders.orders
			(tenant_id, order_number, customer_id, customer_name, customer_phone, total, currency, notes)
			VALUES ($1, $2, $3, $4, $5, $6::float8, $7, $8) RETURNING order_id::text`,
			auth.Tenant(r), number, c.Subject, c.Name, c.Phone, float64(cents)/100, currency, in.Notes).Scan(&id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO orders.order_items (tenant_id, order_id, product_id, name, unit_price, quantity)
			SELECT $1, $2::uuid, p::uuid, n, u, q FROM unnest($3::text[], $4::text[], $5::float8[], $6::int[]) AS t(p, n, u, q)`,
			auth.Tenant(r), id, ids, names, prices, quantities); err != nil {
			return err
		}
		var err error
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

// list devuelve primero los pedidos en curso y después los cerrados recientes.
func (a *API) list(w http.ResponseWriter, r *http.Request) error {
	return a.query(w, r, `SELECT `+cols+` FROM orders.orders
		ORDER BY status IN ('paid', 'cancelled'), created_at DESC LIMIT 200`)
}

func (a *API) cancelMine(w http.ResponseWriter, r *http.Request) error {
	return a.update(w, r, `UPDATE orders.orders SET status = 'cancelled'
		WHERE order_id = $1 AND customer_id = $2 AND status = 'pending'`, chi.URLParam(r, "id"), auth.From(r.Context()).Subject)
}

func (a *API) setStatus(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Status string `json:"status"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if in.Status == "payment" {
		if _, _, err := a.loadQR(r, `SELECT qr_mime, qr_image FROM orders.payment_settings`); errors.Is(err, pgx.ErrNoRows) {
			return httpx.NewError(http.StatusConflict, "qr_missing", "Sube primero el QR de cobro del negocio.")
		} else if err != nil {
			return err
		}
	}
	return a.update(w, r, `UPDATE orders.orders SET status = $2 WHERE order_id = $1`, chi.URLParam(r, "id"), in.Status)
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
