package api

import "testing"

func TestValidTaxID(t *testing.T) {
	for id, want := range map[string]bool{
		"1710034065":    true,  // cédula con verificador correcto
		"1710034064":    false, // un dígito mal
		"1710034065001": true,
		"1710034065000": false,
		"9910034065001": false, // provincia que no existe
		"171003406":     false,
		"17100340 5":    false,
		"":              false,
	} {
		if got := validTaxID(id); got != want {
			t.Errorf("validTaxID(%q) = %v, se esperaba %v", id, got, want)
		}
	}
}

func TestInvoice(t *testing.T) {
	if err := (*Invoice)(nil).validate(); err != nil {
		t.Errorf("consumidor final no lleva datos: %v", err)
	}
	ok := Invoice{IDNumber: " 1710034065 ", Name: " Ana Paz ", Email: "ana@correo.test"}
	if err := ok.validate(); err != nil || ok.Name != "Ana Paz" || ok.IDNumber != "1710034065" {
		t.Errorf("debía aceptarse y quedar sin espacios: %+v, %v", ok, err)
	}
	for _, bad := range []Invoice{
		{IDNumber: "123", Name: "Ana", Email: "ana@correo.test"},
		{IDNumber: "1710034065", Email: "ana@correo.test"},
		{IDNumber: "1710034065", Name: "Ana", Email: "ana"},
	} {
		if bad.validate() == nil {
			t.Errorf("no debía aceptarse: %+v", bad)
		}
	}
}

func TestSpread(t *testing.T) {
	for name, c := range map[string]struct {
		subtotals []int64
		amount    int64
		want      []int64
	}{
		"cabe en el primero":  {[]int64{1000, 500}, 300, []int64{300, 0}},
		"pasa al siguiente":   {[]int64{1000, 500}, 1200, []int64{1000, 200}},
		"quitar el descuento": {[]int64{1000, 500}, 0, []int64{0, 0}},
	} {
		got := spread(c.subtotals, c.amount)
		for i := range c.want {
			if got[i] != c.want[i] {
				t.Errorf("%s: %v, se esperaba %v", name, got, c.want)
				break
			}
		}
	}
}
