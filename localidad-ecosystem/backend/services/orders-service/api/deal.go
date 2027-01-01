package api

import (
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"

	"localidad/backend/shared/httpx"
)

// deal es lo que descuenta un cupón.
type deal struct {
	Kind          string   `json:"kind" db:"kind"`
	DiscountValue *float64 `json:"discount_value" db:"discount_value"`
	// Vacío: toda la cuenta.
	ProductIDs  []string `json:"product_ids" db:"product_ids"`
	ProductName string   `json:"product_name" db:"product_name"`
	// Vale para un solo plato, o un par en el 2 × 1, y no para todos los que haya.
	OneUnit bool `json:"one_unit" db:"one_unit"`
}

type line struct {
	ProductID string  `db:"product_id"`
	Price     float64 `db:"price"`
	Quantity  int     `db:"quantity"`
}

// off es lo que baja de un precio en centavos.
func (d deal) off(price int64) int64 {
	if d.Kind == "percentage" {
		return int64(math.Round(float64(price) * *d.DiscountValue / 100))
	}
	return min(toCents(*d.DiscountValue), price)
}

// worth es lo que descuenta de esa cuenta, en centavos. Un 2 × 1 sin plato no se sabe. El mismo
// cálculo está en el panel, en floor.ts.
func (d deal) worth(lines []line, subtotal int64) (cents int64, known bool) {
	if len(d.ProductIDs) == 0 {
		if d.DiscountValue == nil {
			return 0, false
		}
		return d.off(subtotal), true
	}
	var units []int64
	for _, l := range lines {
		if slices.Contains(d.ProductIDs, l.ProductID) {
			units = append(units, slices.Repeat([]int64{toCents(l.Price)}, l.Quantity)...)
		}
	}
	// El más caro primero: entre dos tamaños, a la persona le conviene ese.
	slices.Sort(units)
	slices.Reverse(units)
	if d.Kind == "two_for_one" {
		for i := 1; i < len(units) && (i == 1 || !d.OneUnit); i += 2 {
			cents += units[i]
		}
		return cents, true
	}
	if d.OneUnit && len(units) > 1 {
		units = units[:1]
	}
	for _, u := range units {
		cents += d.off(u)
	}
	return cents, true
}

// useless dice por qué un cupón no baja nada en esa cuenta.
func (d deal) useless() error {
	switch {
	case d.ProductName == "":
		return httpx.Invalid("Ese cupón no descuenta nada en esta cuenta.")
	case d.Kind == "two_for_one":
		return httpx.NewError(http.StatusConflict, "coupon_no_product", "Este cupón es un 2 × 1 en "+d.ProductName+": hacen falta dos en la cuenta.")
	}
	return httpx.NewError(http.StatusConflict, "coupon_no_product", "Este cupón es para "+d.ProductName+", y no está en la cuenta.")
}

// title es la oferta en palabras, como se imprime: "20 % menos en 1 Tamal lojano".
func (d deal) title() string {
	if d.Kind == "two_for_one" {
		return "2 × 1 en " + d.ProductName
	}
	if d.Kind == "percentage" && *d.DiscountValue == 100 && d.ProductName != "" {
		return "Gratis: 1 " + d.ProductName
	}
	number := strings.Replace(strings.TrimSuffix(strings.TrimRight(fmt.Sprintf("%.2f", *d.DiscountValue), "0"), "."), ".", ",", 1)
	head := number + " % menos"
	if d.Kind == "fixed_amount" {
		if strings.Contains(number, ",") {
			number = strings.Replace(fmt.Sprintf("%.2f", *d.DiscountValue), ".", ",", 1)
		}
		head = "$" + number + " menos"
	}
	if d.ProductName == "" {
		return head + " en tu cuenta"
	}
	return head + " en 1 " + d.ProductName
}
