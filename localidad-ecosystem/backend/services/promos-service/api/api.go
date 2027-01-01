// Package api implementa las promociones y cupones de cada negocio.
package api

import (
	"encoding/json"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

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
	r.Route("/api/promos", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant)
		r.Method("GET", "/current", httpx.Handler(a.current))
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireManager)
			r.Method("GET", "/", httpx.Handler(a.list))
			r.Method("POST", "/", httpx.Handler(a.create))
			r.Method("PUT", "/{id}", httpx.Handler(a.update))
			r.Method("DELETE", "/{id}", httpx.Handler(a.remove))
		})
	})
}

type Promotion struct {
	ID            string   `json:"promotion_id" db:"promotion_id"`
	Title         string   `json:"title" db:"title"`
	Description   string   `json:"description" db:"description"`
	Kind          string   `json:"kind" db:"kind"`
	DiscountValue *float64 `json:"discount_value" db:"discount_value"`
	CouponCode    *string  `json:"coupon_code" db:"coupon_code"`
	HasCoupon     bool     `json:"has_coupon" db:"has_coupon"`
	// Cuántas personas pueden tenerlo. null: sin límite.
	CouponLimit *int `json:"coupon_limit" db:"coupon_limit"`
	// A qué platos se aplica el cupón. Vacío: a toda la cuenta.
	ProductIDs  []string `json:"product_ids" db:"product_ids"`
	ProductName string   `json:"product_name" db:"product_name"`
	// Vale para un solo plato de la cuenta.
	OneUnit  bool            `json:"one_unit" db:"one_unit"`
	StartsAt time.Time       `json:"starts_at" db:"starts_at"`
	EndsAt   time.Time       `json:"ends_at" db:"ends_at"`
	IsActive bool            `json:"is_active" db:"is_active"`
	Banner   json.RawMessage `json:"banner" db:"banner"`
	Validity string          `json:"validity" db:"validity"`
}

const cols = `promotion_id::text, title, description, kind, discount_value::float8 AS discount_value, coupon_code, coupon_code IS NOT NULL AS has_coupon, coupon_limit,
	product_ids::text[] AS product_ids, product_name, one_unit,
	starts_at, ends_at, is_active, banner,
	CASE WHEN NOT is_active THEN 'paused' WHEN now() < starts_at THEN 'scheduled'
	     WHEN now() >= ends_at THEN 'expired' ELSE 'current' END AS validity`

type input struct {
	Title         string    `json:"title"`
	Description   string    `json:"description"`
	Kind          string    `json:"kind"`
	DiscountValue *float64  `json:"discount_value"`
	CouponCode    *string   `json:"coupon_code"`
	CouponLimit   *int      `json:"coupon_limit"`
	ProductIDs    []string  `json:"product_ids"`
	ProductName   string    `json:"product_name"`
	OneUnit       bool      `json:"one_unit"`
	StartsAt      time.Time `json:"starts_at"`
	EndsAt        time.Time `json:"ends_at"`
	IsActive      bool      `json:"is_active"`
	Animation     string    `json:"animation"`
}

var couponRe = regexp.MustCompile(`^[A-Z0-9-]{3,30}$`)

func (in *input) validate() error {
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" || len(in.Title) > 120 {
		return httpx.Invalid("El título es obligatorio y admite hasta 120 caracteres.")
	}
	switch in.Kind {
	case "percentage":
		if in.DiscountValue == nil || *in.DiscountValue <= 0 || *in.DiscountValue > 100 {
			return httpx.Invalid("El porcentaje debe estar entre 1 y 100.")
		}
	case "fixed_amount":
		if in.DiscountValue == nil || *in.DiscountValue <= 0 {
			return httpx.Invalid("El descuento debe ser mayor que cero.")
		}
	case "two_for_one", "announcement":
		in.DiscountValue = nil
	default:
		return httpx.Invalid("El tipo de promoción no es válido.")
	}
	if in.CouponCode != nil {
		code := strings.ToUpper(strings.TrimSpace(*in.CouponCode))
		in.CouponCode = &code
		if code == "" {
			in.CouponCode = nil
		} else if !couponRe.MatchString(code) {
			return httpx.Invalid("El cupón admite de 3 a 30 letras, números o guiones.")
		}
	}
	in.ProductName = strings.TrimSpace(in.ProductName)
	if in.ProductIDs == nil || in.Kind == "announcement" {
		in.ProductIDs, in.ProductName = []string{}, ""
	}
	if (len(in.ProductIDs) == 0) != (in.ProductName == "") || len(in.ProductIDs) > 100 || utf8.RuneCountInString(in.ProductName) > 200 {
		return httpx.Invalid("Revisa el plato de la promoción.")
	}
	in.OneUnit = in.OneUnit && len(in.ProductIDs) > 0
	if in.CouponCode == nil {
		in.CouponLimit = nil
	} else if in.CouponLimit != nil && (*in.CouponLimit < 1 || *in.CouponLimit > 100_000) {
		return httpx.Invalid("Los cupones disponibles van de 1 a 100 000. Déjalo vacío si no hay límite.")
	}
	if in.StartsAt.IsZero() || !in.EndsAt.After(in.StartsAt) {
		return httpx.Invalid("La fecha final debe ser posterior a la inicial.")
	}
	switch in.Animation {
	case "slide-in", "fade", "pulse":
	case "":
		in.Animation = "fade"
	default:
		return httpx.Invalid("La animación no es válida.")
	}
	return nil
}

func (a *API) scope(r *http.Request) db.Scope {
	c := auth.From(r.Context())
	return db.Scope{TenantID: auth.Tenant(r), Actor: c.Subject, Places: c.Places}
}

// query oculta el cupón a quien no inició sesión: hasta entonces solo sabe que existe.
func (a *API) query(w http.ResponseWriter, r *http.Request, sql string) error {
	var out []Promotion
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.List[Promotion](r.Context(), tx, sql)
		return err
	})
	if err != nil {
		return err
	}
	// El código es para quien tiene cuenta. El invitado de una mesa solo dio un nombre.
	if c := auth.From(r.Context()); c.Role == auth.Visitor || c.Guest {
		for i := range out {
			out[i].CouponCode = nil
		}
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func (a *API) current(w http.ResponseWriter, r *http.Request) error {
	return a.query(w, r, `SELECT `+cols+` FROM promos.promotions
		WHERE is_active AND now() >= starts_at AND now() < ends_at ORDER BY ends_at`)
}

func (a *API) list(w http.ResponseWriter, r *http.Request) error {
	return a.query(w, r, `SELECT `+cols+` FROM promos.promotions ORDER BY ends_at DESC`)
}

func (a *API) save(w http.ResponseWriter, r *http.Request, status int, sql, first string) error {
	var in input
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	if err := in.validate(); err != nil {
		return err
	}
	var out Promotion
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		out, err = db.One[Promotion](r.Context(), tx, sql+` RETURNING `+cols, first, in.Title, in.Description, in.Kind,
			in.DiscountValue, in.CouponCode, in.StartsAt, in.EndsAt, in.IsActive, in.Animation, in.CouponLimit,
			in.ProductIDs, in.ProductName, in.OneUnit)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, status, out)
	return nil
}

func (a *API) create(w http.ResponseWriter, r *http.Request) error {
	return a.save(w, r, http.StatusCreated, `INSERT INTO promos.promotions
		(tenant_id, title, description, kind, discount_value, coupon_code, starts_at, ends_at, is_active, banner, coupon_limit, product_ids, product_name, one_unit)
		VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8, $9, jsonb_build_object('animation', $10::text), $11, $12::text[]::uuid[], $13, $14)`, auth.Tenant(r))
}

func (a *API) update(w http.ResponseWriter, r *http.Request) error {
	return a.save(w, r, http.StatusOK, `UPDATE promos.promotions SET title = $2, description = $3, kind = $4,
		discount_value = $5::float8, coupon_code = $6, starts_at = $7, ends_at = $8, is_active = $9,
		banner = banner || jsonb_build_object('animation', $10::text), coupon_limit = $11,
		product_ids = $12::text[]::uuid[], product_name = $13, one_unit = $14 WHERE promotion_id = $1`, chi.URLParam(r, "id"))
}

func (a *API) remove(w http.ResponseWriter, r *http.Request) error {
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `DELETE FROM promos.promotions WHERE promotion_id = $1`, chi.URLParam(r, "id"))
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
