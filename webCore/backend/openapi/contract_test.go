// Package openapi comprueba que las rutas de los servicios y el contrato coinciden.
package openapi

import (
	"net/http"
	"os"
	"sort"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"gopkg.in/yaml.v3"

	catalog "localidad/backend/services/catalog-service/api"
	loyalty "localidad/backend/services/loyalty-service/api"
	media "localidad/backend/services/media-service/api"
	observability "localidad/backend/services/observability-service/api"
	orders "localidad/backend/services/orders-service/api"
	promos "localidad/backend/services/promos-service/api"
	reservations "localidad/backend/services/reservations-service/api"
	tenantauth "localidad/backend/services/tenant-auth-service/api"
	"localidad/backend/shared/auth"
)

func TestRoutesMatchContract(t *testing.T) {
	raw, err := os.ReadFile("openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var doc struct {
		Paths map[string]map[string]any `yaml:"paths"`
	}
	if err := yaml.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	contract := map[string]bool{}
	for path, ops := range doc.Paths {
		for method := range ops {
			if method != "parameters" {
				contract[strings.ToUpper(method)+" "+path] = true
			}
		}
	}

	tokens := auth.NewTokens("secreto-de-prueba-de-32-caracteres", "prueba")
	root := chi.NewRouter()
	for _, routes := range []func(chi.Router){
		tenantauth.New(nil, tokens, 0, tenantauth.Mailer{}, tenantauth.NewGoogle("")).Routes,
		catalog.New(nil, tokens).Routes,
		promos.New(nil, tokens).Routes,
		reservations.New(nil, tokens, nil).Routes,
		orders.New(nil, tokens, nil, "", "", "").Routes,
		loyalty.New(nil, tokens, nil, "").Routes,
		media.New(nil, tokens, "", 0).Routes,
		observability.New(nil, tokens, nil, observability.Config{}).Routes,
	} {
		root.Group(routes)
	}
	served := map[string]bool{}
	_ = chi.Walk(root, func(method, route string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		if !strings.HasPrefix(route, "/internal/") {
			served[method+" "+strings.TrimSuffix(route, "/")] = true
		}
		return nil
	})

	report := func(a, b map[string]bool, msg string) {
		var missing []string
		for k := range a {
			if !b[k] {
				missing = append(missing, k)
			}
		}
		sort.Strings(missing)
		for _, m := range missing {
			t.Errorf("%s: %s", msg, m)
		}
	}
	report(contract, served, "está en el contrato pero ningún servicio la atiende")
	report(served, contract, "la atiende un servicio pero falta en el contrato")
}
