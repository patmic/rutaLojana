// Package api implementa la carta de cada negocio: categorías y productos.
package api

import (
	"encoding/json"
	"math"
	"net/http"
	"net/url"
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
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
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
}

type Product struct {
	ID          string          `json:"product_id" db:"product_id"`
	CategoryID  string          `json:"category_id" db:"category_id"`
	Name        string          `json:"name" db:"name"`
	Description string          `json:"description" db:"description"`
	Price       float64         `json:"price" db:"price"`
	Currency    string          `json:"currency" db:"currency"`
	ImageURL    *string         `json:"image_url" db:"image_url"`
	Tags        []string        `json:"tags" db:"tags"`
	Attributes  json.RawMessage `json:"attributes" db:"attributes"`
	Position    int             `json:"position" db:"position"`
	IsAvailable bool            `json:"is_available" db:"is_available"`
}

type categoryInput struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Position    int    `json:"position"`
	IsActive    bool   `json:"is_active"`
}

type productInput struct {
	CategoryID  string   `json:"category_id"`
	Name        string   `json:"name"`
	Description string   `json:"description"`
	Price       float64  `json:"price"`
	ImageURL    *string  `json:"image_url"`
	Tags        []string `json:"tags"`
	Position    int      `json:"position"`
	IsAvailable bool     `json:"is_available"`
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
	if in.Price < 0 || in.Price > 1_000_000 {
		return httpx.Invalid("El precio no es válido.")
	}
	in.Price = math.Round(in.Price*100) / 100
	if in.ImageURL != nil && *in.ImageURL == "" {
		in.ImageURL = nil
	}
	if in.ImageURL != nil {
		if u, err := url.Parse(*in.ImageURL); err != nil || u.Host == "" || (u.Scheme != "https" && u.Scheme != "http") {
			return httpx.Invalid("La imagen debe ser una dirección http o https.")
		}
	}
	if in.Tags == nil {
		in.Tags = []string{}
	}
	return nil
}

const categoryCols = `category_id::text, name, description, position, is_active`
const productCols = `product_id::text, category_id::text, name, description, price::float8 AS price,
	currency::text, image_url, tags, attributes, position, is_available`

func (a *API) scope(r *http.Request) db.Scope {
	return db.Scope{TenantID: auth.Tenant(r), Actor: auth.From(r.Context()).Subject}
}

type menuCategory struct {
	Category
	Products []Product `json:"products"`
}

// menu es lo que ve el público: solo categorías activas y productos disponibles.
func (a *API) menu(w http.ResponseWriter, r *http.Request) error {
	menu := []menuCategory{}
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		cats, err := db.List[Category](r.Context(), tx, `SELECT `+categoryCols+` FROM catalog.categories WHERE is_active ORDER BY position, name`)
		if err != nil {
			return err
		}
		products, err := db.List[Product](r.Context(), tx, `SELECT `+productCols+` FROM catalog.products WHERE is_available ORDER BY position, name`)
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
	return list[Category](a, w, r, `SELECT `+categoryCols+` FROM catalog.categories ORDER BY position, name`)
}

func (a *API) listProducts(w http.ResponseWriter, r *http.Request) error {
	return list[Product](a, w, r, `SELECT `+productCols+` FROM catalog.products ORDER BY position, name`)
}

func (a *API) createCategory(w http.ResponseWriter, r *http.Request) error {
	var in categoryInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Category](a, w, r, http.StatusCreated, `INSERT INTO catalog.categories (tenant_id, name, description, position, is_active)
		VALUES ($1, $2, $3, $4, $5) RETURNING `+categoryCols, auth.Tenant(r), in.Name, in.Description, in.Position, in.IsActive)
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
		(tenant_id, category_id, name, description, price, image_url, tags, position, is_available)
		VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8, $9) RETURNING `+productCols,
		auth.Tenant(r), in.CategoryID, in.Name, in.Description, in.Price, in.ImageURL, in.Tags, in.Position, in.IsAvailable)
}

func (a *API) updateProduct(w http.ResponseWriter, r *http.Request) error {
	var in productInput
	if err := decode(r, &in); err != nil {
		return err
	}
	return one[Product](a, w, r, http.StatusOK, `UPDATE catalog.products SET category_id = $2, name = $3, description = $4,
		price = $5::float8, image_url = $6, tags = $7, position = $8, is_available = $9
		WHERE product_id = $1 RETURNING `+productCols,
		chi.URLParam(r, "id"), in.CategoryID, in.Name, in.Description, in.Price, in.ImageURL, in.Tags, in.Position, in.IsAvailable)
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

func list[T any](a *API, w http.ResponseWriter, r *http.Request, sql string) error {
	var out []T
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[T](r.Context(), tx, sql)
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
