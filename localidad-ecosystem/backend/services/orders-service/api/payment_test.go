package api

import (
	"reflect"
	"testing"
)

func TestHowPaid(t *testing.T) {
	for _, c := range []struct {
		name   string
		in     payInput
		totals []float64
		want   []howPaid
	}{
		{"una sola forma", payInput{PaymentMethod: "card"}, []float64{3, 4}, []howPaid{{Method: "card"}, {Method: "card"}}},
		{"mitad y mitad en un pedido", payInput{Payments: []payment{{"cash", 15}, {"transfer", 10.5}}}, []float64{25.5},
			[]howPaid{{mixed, map[string]float64{"cash": 15, "transfer": 10.5}}}},
		{"el corte cae dentro de un pedido", payInput{Payments: []payment{{"cash", 5}, {"card", 5}}}, []float64{3, 4, 3},
			[]howPaid{{Method: "cash"}, {mixed, map[string]float64{"cash": 2, "card": 2}}, {Method: "card"}}},
		{"centavos que no caben en binario", payInput{Payments: []payment{{"cash", 0.1}, {"qr", 0.2}}}, []float64{0.3},
			[]howPaid{{mixed, map[string]float64{"cash": 0.1, "qr": 0.2}}}},
		{"dos partes de la misma forma son una", payInput{Payments: []payment{{"cash", 1}, {"cash", 2}}}, []float64{3}, []howPaid{{Method: "cash"}}},
	} {
		got, err := c.in.spread(c.totals)
		if err != nil || !reflect.DeepEqual(got, c.want) {
			t.Errorf("%s: obtuve %+v (%v)", c.name, got, err)
		}
	}
	for name, in := range map[string]payInput{
		"no alcanza":        {Payments: []payment{{"cash", 5}, {"card", 4}}},
		"sobra":             {Payments: []payment{{"cash", 5}, {"card", 6}}},
		"negativo":          {Payments: []payment{{"cash", 15}, {"card", -5}}},
		"forma desconocida": {Payments: []payment{{"cash", 5}, {"cheque", 5}}},
		"mixed a secas":     {PaymentMethod: mixed},
		"nada":              {},
	} {
		if _, err := in.spread([]float64{10}); err == nil {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
}
