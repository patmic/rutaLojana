package api

import "testing"

func TestDemandKey(t *testing.T) {
	for _, tc := range []struct {
		event demandEvent
		key   string
		ok    bool
	}{
		{demandEvent{"search", "  Cecina   LOJANA "}, "cecina lojana", true},
		{demandEvent{"search", "ce"}, "", false},
		{demandEvent{"search_empty", "maria@correo.test"}, "", false},
		{demandEvent{"search", "0991234567"}, "", false},
		{demandEvent{"product", "Tamal lojano"}, "Tamal lojano", true},
		{demandEvent{"product", ""}, "", false},
		{demandEvent{"visit", "cualquier cosa"}, "", true}, // no guarda lo que no hace falta
	} {
		key, ok := demandKey(tc.event)
		if ok != tc.ok || (ok && key != tc.key) {
			t.Errorf("%+v: obtuve %q, %v", tc.event, key, ok)
		}
	}
}
