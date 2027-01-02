package api

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"localidad/backend/shared/auth"
)

func TestDemoLoginNeedsEverySwitch(t *testing.T) {
	for _, c := range []struct {
		quick, seed, env string
		on               bool
	}{
		{"true", "true", "development", true},
		{"", "true", "development", false},
		{"true", "false", "development", false},
		{"true", "true", "production", false},
		{"true", "true", "", false},
	} {
		t.Setenv("DEMO_QUICK_LOGIN", c.quick)
		t.Setenv("SEED_DEMO_DATA", c.seed)
		t.Setenv("ENVIRONMENT", c.env)
		if on := demoAccounts() != nil; on != c.on {
			t.Errorf("%+v: encendido = %v", c, on)
		}
		if c.on {
			continue
		}
		r := chi.NewRouter()
		New(nil, auth.NewTokens("secreto-de-prueba-de-32-caracteres", "prueba"), 0, Mailer{}, NewGoogle("")).Routes(r)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("POST", "/api/auth/demo", strings.NewReader(`{"email":"a@b.test"}`)))
		if w.Code != 404 {
			t.Errorf("%+v: POST respondió %d", c, w.Code)
		}
		w = httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", "/api/auth/demo", nil))
		if w.Code != 200 || strings.TrimSpace(w.Body.String()) != "[]" {
			t.Errorf("%+v: GET respondió %d %s", c, w.Code, w.Body)
		}
	}
}
