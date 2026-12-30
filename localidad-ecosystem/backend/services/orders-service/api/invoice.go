package api

import (
	"regexp"
	"strings"
	"unicode/utf8"

	"localidad/backend/shared/httpx"
)

// Invoice son los datos que el negocio copia en su facturador. Aquí no se emite la
// factura. Sin datos es consumidor final.
type Invoice struct {
	IDNumber string `json:"id_number"` // cédula o RUC
	Name     string `json:"name"`
	Email    string `json:"email"`
}

var emailRe = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]+$`)

func (in *Invoice) validate() error {
	if in == nil {
		return nil
	}
	in.IDNumber, in.Name, in.Email = strings.TrimSpace(in.IDNumber), strings.TrimSpace(in.Name), strings.TrimSpace(in.Email)
	if !validTaxID(in.IDNumber) {
		return httpx.Invalid("Revisa la cédula (10 números) o el RUC (13 números) de la factura.")
	}
	if in.Name == "" || utf8.RuneCountInString(in.Name) > 120 {
		return httpx.Invalid("La factura necesita el nombre o la razón social.")
	}
	if len(in.Email) > 160 || !emailRe.MatchString(in.Email) {
		return httpx.Invalid("La factura necesita un correo válido, para enviarla.")
	}
	return nil
}

// validTaxID acepta una cédula con su dígito verificador correcto, o un RUC de 13
// números de una provincia que exista. El verificador del RUC no se revisa: el SRI ya
// emite números que no lo cumplen.
func validTaxID(id string) bool {
	if len(id) != 10 && len(id) != 13 {
		return false
	}
	for _, c := range id {
		if c < '0' || c > '9' {
			return false
		}
	}
	if p := id[:2]; (p < "01" || p > "24") && p != "30" {
		return false
	}
	if len(id) == 13 {
		return id[10:] != "000"
	}
	sum := 0
	for i := range 9 {
		n := int(id[i] - '0')
		if i%2 == 0 {
			if n *= 2; n > 9 {
				n -= 9
			}
		}
		sum += n
	}
	return (10-sum%10)%10 == int(id[9]-'0')
}

// cleanCoupon deja el cupón como lo guardan las promociones, o en nil si vino vacío.
func cleanCoupon(c **string) error {
	if *c == nil {
		return nil
	}
	code := strings.ToUpper(strings.TrimSpace(**c))
	if code == "" {
		*c = nil
		return nil
	}
	if !couponRe.MatchString(code) {
		return httpx.Invalid("El cupón tiene de 3 a 30 letras, números o guiones.")
	}
	*c = &code
	return nil
}

var couponRe = regexp.MustCompile(`^[A-Z0-9-]{3,30}$`)
