package api

import (
	"encoding/json"
	"testing"
)

func TestChoose(t *testing.T) {
	var p product
	if err := json.Unmarshal([]byte(`{"name": "Lomo", "price": 9.10, "options": [
		{"name": "Término", "required": true, "max": 1, "choices": [{"name": "Medio", "price": 0}, {"name": "Tres cuartos", "price": 0}]},
		{"name": "Extras", "max": 2, "choices": [{"name": "Queso", "price": 0.35}, {"name": "Tocino", "price": 0.85}, {"name": "Huevo", "price": 0.5}]}]}`), &p); err != nil {
		t.Fatal(err)
	}
	medium := choice{"Término", "Medio"}

	chosen, cents, err := p.choose([]choice{{"Extras", "Tocino"}, medium, {"Extras", "Queso"}})
	if err != nil || cents != 1030 || len(chosen) != 3 {
		t.Errorf("9.10 + 0.35 + 0.85 son 1030 centavos con 3 opciones; obtuve %d, %v, %v", cents, chosen, err)
	}
	for name, picked := range map[string][]choice{
		"sin la opción obligatoria": {{"Extras", "Queso"}},
		"dos veces una de elegir 1": {medium, {"Término", "Tres cuartos"}},
		"más del máximo":            {medium, {"Extras", "Queso"}, {"Extras", "Tocino"}, {"Extras", "Huevo"}},
		"una que no existe":         {medium, {"Extras", "Caviar"}},
		"la misma repetida":         {medium, medium},
	} {
		if _, _, err := p.choose(picked); err == nil {
			t.Errorf("%s: debía rechazarse", name)
		}
	}
	p.Price = nil
	if _, _, err := p.choose([]choice{medium}); err == nil {
		t.Error("un plato sin precio no se puede pedir")
	}
}
