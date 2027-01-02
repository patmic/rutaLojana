package api

import "testing"

func TestStamps(t *testing.T) {
	per := 5.0
	visit, amount := rules{EarnRule: "visit"}, rules{EarnRule: "amount", AmountPerStamp: &per}
	for _, tc := range []struct {
		name  string
		rule  rules
		total float64
		want  int
	}{
		{"por visita no importa el valor", visit, 1.20, 1},
		{"no alcanza", amount, 4.99, 0},
		{"justo", amount, 5, 1},
		{"no se redondea hacia arriba", amount, 14.99, 2},
		{"un error de dígitos tiene tope", amount, 50_000, maxStamps},
		{"sin valor configurado", rules{EarnRule: "amount"}, 20, 0},
	} {
		if got := tc.rule.stamps(tc.total); got != tc.want {
			t.Errorf("%s: esperaba %d, obtuve %d", tc.name, tc.want, got)
		}
	}
}

func TestNext(t *testing.T) {
	rewards := []Reward{{Name: "Café", Cost: 5}, {Name: "Tamal", Cost: 10}}
	for balance, want := range map[int]string{0: "Café", 5: "Tamal", 9: "Tamal", 10: "Tamal", 30: "Tamal"} {
		if got := next(rewards, balance); got == nil || got.Name != want {
			t.Errorf("con %d estrellas el siguiente premio es %s, obtuve %v", balance, want, got)
		}
	}
	if next(nil, 3) != nil {
		t.Error("sin premios no hay siguiente")
	}
}

func TestValidLevels(t *testing.T) {
	if !validLevels(nil) || !validLevels([]Level{{Name: "Café"}, {Name: "Plata", From: 20}, {Name: "Oro", From: 40}}) {
		t.Error("sin niveles o en orden, son válidos")
	}
	for name, bad := range map[string][]Level{
		"no empieza en 0": {{Name: "Plata", From: 20}},
		"desorden":        {{Name: "Café"}, {Name: "Oro", From: 40}, {Name: "Plata", From: 20}},
		"sin nombre":      {{Name: " "}},
	} {
		if validLevels(bad) {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
}
