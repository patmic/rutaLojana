// Package api implementa la carta de cada negocio: categorías y productos.
package api

import (
	"encoding/json"
	"math"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

type API struct {
	db     *db.DB
	tokens *auth.Tokens
}

func New(d *db.DB, t *auth.Tokens) *API { return &API{d, t} }

func (a *API) Routes(r chi.Router) {
	r.Route("/api/catalog", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.Method("GET", "/menu", httpx.Handler(a.menu))
		r.With(auth.RequireStaff).Method("GET", "/stock", httpx.Handler(a.stock))
		r.With(auth.RequireStaff).Method("PUT", "/products/{id}/stock", httpx.Handler(a.setStock))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("POST", "/copy", httpx.Handler(a.copyMenu))
			r.Method("GET", "/categories", httpx.Handler(a.listCategories))
			r.Method("POST", "/categories", httpx.Handler(a.createCategory))
			r.Method("PUT", "/categories/{id}", httpx.Handler(a.updateCategory))
			r.Method("DELETE", "/categories/{id}", httpx.Handler(a.remove("categories", "category_id")))
			r.Method("GET", "/products", httpx.Handler(a.listProducts))
			r.Method("POST", "/products", httpx.Handler(a.createProduct))
			r.Method("PUT", "/products/{id}", httpx.Handler(a.updateProduct))
			r.Method("DELETE", "/products/{id}", httpx.Handler(a.remove("products", "product_id")))
		})
	})
}

type Category struct {
	ID          string `json:"category_id" db:"category_id"`
	Name        string `json:"name" db:"name"`
	Description string `json:"description" db:"description"`
	Position    int    `json:"position" db:"position"`
	IsActive    bool   `json:"is_active" db:"is_active"`
	// Cada local tiene su menú. null es el principal.
	LocationID *string `json:"location_id" db:"location_id"`
}

type Product struct {
	ID          string          `json:"product_id" db:"product_id"`
	CategoryID  string          `json:"category_id" db:"category_id"`
	Name        string          `json:"name" db:"name"`
	Description string          `json:"description" db:"description"`
	Price       *float64        `json:"price" db:"price"` // sin precio: "Consultar"
	Currency    string          `json:"currency" db:"currency"`
	ImageURL    *string         `json:"image_url" db:"image_url"`
	Tags        []string        `json:"tags" db:"tags"`
	Attributes  json.RawMessage `json:"attributes" db:"attributes"`
	Position    int             `json:"position" db:"position"`
	IsAvailable bool            `json:"is_available" db:"is_available"`
	Options     []Option        `json:"options" db:"options"`
	Ingredients []string        `json:"ingredients" db:"ingredients"`
	ModelURL    *string         `json:"model_url" db:"model_url"`
	ImageCredit string          `json:"image_credit" db:"image_credit"`
	LocationID  *string         `json:"location_id" db:"location_id"` // el de su categoría
}

// Option es una pregunta del plato, como "Término de la carne".
type Option struct {
	Name     string   `json:"name"`
	Required bool     `json:"required"`
	Max      int      `json:"max"`
	Choices  []Choice `json:"choices"`
}

type Choice struct {
	Name  string  `json:"name"`
	Price float64 `json:"price"` // se suma al precio del plato
}

type categoryInput struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Position    int    `json:"position"`
	IsActive    bool   `json:"is_active"`
	// Solo al crearla: una categoría no se muda de local, se copia.
	LocationID *string `json:"location_id"`
}

type productInput struct {
	CategoryID  string   `json:"category_id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Price       *float64 `json:"price"`
	ImageURL    *string  `json:"image_url"`
	Tags        []string `json:"tags"`
	Position    int      `json:"position"`
	IsAvailable bool     `json:"is_available"`
	Options     []Option `json:"options"`
	Ingredients []string `json:"ingredients"`
	ModelURL    *string  `json:"model_url"`
	ImageCredit string   `json:"image_credit"`
}

func (in *categoryInput) validate() error {
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 80 {
		return httpx.Invalid("El nombre de la categoría es obligatorio y admite hasta 80 caracteres.")
	}
	return nil
}

func (in *productInput) validate() error {
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" || len(in.Name) > 120 {
		return httpx.Invalid("El nombre del producto es obligatorio y admite hasta 120 caracteres.")
	}
	if in.Price != nil {
		if *in.Price < 0 || *in.Price > 1_000_000 {
			return httpx.Invalid("El precio no es válido.")
		}
		*in.Price = cents(*in.Price)
	}
	var err error
	if in.ImageURL, err = httpx.AssetURL(in.ImageURL); err != nil {
		return err
	}
	if in.ModelURL, err = httpx.AssetURL(in.ModelURL); err != nil {
		return err
	}
	if len(in.ImageCredit) > 200 {
		return httpx.Invalid("El crédito de la foto admite hasta 200 caracteres.")
	}
	if in.Tags == nil {
		in.Tags = []string{}
	}
	if in.Ingredients, err = cleanList(in.Ingredients); err != nil {
		return err
	}
	in.Options, err = cleanOptions(in.Options)
	return err
}

func cents(v float64) float64 { return math.Round(v*100) / 100 }

func cleanList(in []string) ([]string, error) {
	out := []string{}
	for _, s := range in {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
		if len(s) > 60 || len(out) > 30 {
			return nil, httpx.Invalid("Escribe hasta 30 ingredientes de 60 caracteres cada uno.")
		}
	}
	return out, nil
}

// cleanOptions exige nombres únicos porque el pedido elige por nombre.
func cleanOptions(in []Option) ([]Option, error) {
	invalid := httpx.Invalid("Cada pregunta necesita un nombre distinto y entre 1 y 20 respuestas distintas.")
	if len(in) > 8 {
		return nil, httpx.Invalid("Un plato admite hasta 8 preguntas.")
	}
	groups := map[string]bool{}
	out := []Option{}
	for _, o := range in {
		o.Name = strings.TrimSpace(o.Name)
		if o.Name == "" || len(o.Name) > 60 || groups[o.Name] || len(o.Choices) == 0 || len(o.Choices) > 20 {
			return nil, invalid
		}
		groups[o.Name] = true
		names := map[string]bool{}
		for i := range o.Choices {
			c := &o.Choices[i]
			c.Name = strings.TrimSpace(c.Name)
			if c.Name == "" || len(c.Name) > 60 || names[c.Name] {
				return nil, invalid
			}
			if c.Price < 0 || c.Price > 10_000 {
				return nil, httpx.Invalid("El valor adicional de una respuesta no es válido.")
			}
			names[c.Name] = true
			c.Price = cents(c.Price)
		}
		o.Max = min(max(o.Max, 1), len(o.Choices))
		out = append(out, o)
	}
	return out, nil
}

const categoryCols = `category_id::text, name, description, position, is_active, location_id::text`
const productCols = `product_id::text, category_id::text, name, description, price::float8 AS price,
	currency::text, image_url, tags, attributes, position, is_available, options, ingredients, model_url, image_credit, location_id::text`

func (a *API) scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	return db.Scope{TenantID: auth.Tenant(r), Actor: c.Subject, Places: c.Places}
}

type menuCategory struct {
	Category
	Products []Product `json:"products"`
}

// place lee un local de la dirección. Sin valor es el principal.
func place(r *http.Request) *string {
	if v := r.URL.Query().Get("location"); v != "" && v != "principal" {
		return &v
	}
	return nil
}

// menu es lo que ve el público en un local: solo categorías activas y productos disponibles.
func (a *API) menu(w http.ResponseWriter, r *http.Request) error {
	menu, at := []menuCategory{}, place(r)
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		cats, err := db.List[Category](r.Context(), tx, `SELECT `+categoryCols+` FROM catalog.categories
			WHERE is_active AND location_id IS NOT DISTINCT FROM $1::uuid ORDER BY position, name`, at)
		if err != nil {
			return err
		}
		products, err := db.List[Product](r.Context(), tx, `SELECT `+productCols+` FROM catalog.products
			WHERE is_available AND location_id IS NOT DISTINCT FROM $1::uuid ORDER BY position, name`, at)
		if err != nil {
			return err
		}
		byCat := map[string][]Product{}
		for _, p := range products {
			byCat[p.CategoryID] = append(byCat[p.CategoryID], p)
		}
		for _, c := range cats {
			if len(byCat[c.ID]) > 0 {
				menu = append(menu, menuCategory{c, byCat[c.ID]})
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, menu)
	return nil
}

func (a *API) listCategories(w http.ResponseWriter, r *http.Request) error {
	return list[Category](a, w, r, `SELECT `+categoryCols+` FROM catalog.categories
		WHERE location_id IS NOT DISTINCT FROM $1::uuid ORDER BY position, name`, place(r))
}

func (a *API) listProducts(w http.ResponseWriter, r *http.Request) error {
	return list[Product](a, w, r, `SELECT `+productCols+` FROM catalog.products
		WHERE location_id IS NOT DISTINCT FROM $1::uuid ORDER BY position, name`, place(r))
}

func (a *API) createCategory(w http.ResponseWriter, r *http.Request) error {
	var in categoryInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Category](a, w, r, http.StatusCreated, `INSERT INTO catalog.categories (tenant_id, name, description, position, is_active, location_id)
		VALUES ($1, $2, $3, $4, $5, $6) RETURNING `+categoryCols, auth.Tenant(r), in.Name, in.Description, in.Position, in.IsActive, in.LocationID)
}

func (a *API) updateCategory(w http.ResponseWriter, r *http.Request) error {
	var in categoryInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Category](a, w, r, http.StatusOK, `UPDATE catalog.categories SET name = $2, description = $3, position = $4, is_active = $5
		WHERE category_id = $1 RETURNING `+categoryCols, chi.URLParam(r, "id"), in.Name, in.Description, in.Position, in.IsActive)
}

func (a *API) createProduct(w http.ResponseWriter, r *http.Request) error {
	var in productInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Product](a, w, r, http.StatusCreated, `INSERT INTO catalog.products
		(tenant_id, category_id, name, description, price, image_url, tags, position, is_available, options, ingredients, model_url, image_credit)
		VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING `+productCols,
		auth.Tenant(r), in.CategoryID, in.Name, in.Description, in.Price, in.ImageURL, in.Tags, in.Position, in.IsAvailable,
		in.Options, in.Ingredients, in.ModelURL, in.ImageCredit)
}

func (a *API) updateProduct(w http.ResponseWriter, r *http.Request) error {
	var in productInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Product](a, w, r, http.StatusOK, `UPDATE catalog.products SET category_id = $2, name = $3, description = $4,
		price = $5::float8, image_url = $6, tags = $7, position = $8, is_available = $9,
		options = $10, ingredients = $11, model_url = $12, image_credit = $13
		WHERE product_id = $1 RETURNING `+productCols,
		chi.URLParam(r, "id"), in.CategoryID, in.Name, in.Description, in.Price, in.ImageURL, in.Tags, in.Position, in.IsAvailable,
		in.Options, in.Ingredients, in.ModelURL, in.ImageCredit)
}

func (a *API) remove(table, key string) httpx.Handler {
	return func(w http.ResponseWriter, r *http.Request) error {
		err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
			tag, err := tx.Exec(r.Context(), `DELETE FROM catalog.`+table+` WHERE `+key+` = $1`, chi.URLParam(r, "id"))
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
}

type validator interface{ validate() error }

func decode(r *http.Request, in validator) error {
	if err := httpx.Decode(r, in); err != nil {
		return err
	}
	return in.validate()
}

func list[T any](a *API, w http.ResponseWriter, r *http.Request, sql string, args ...any) error {
	var out []T
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[T](r.Context(), tx, sql, args...)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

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
