package api

import (
	"testing"

	"localidad/backend/shared/auth"
)

func TestActor(t *testing.T) {
	for want, c := range map[string]auth.Claims{
		"Ana (Despachos)":          {Role: auth.TenantStaff, Job: auth.Dispatch, Name: "Ana", Email: "ana@prueba.test"},
		"ana@prueba.test (Cocina)": {Role: auth.TenantStaff, Job: auth.Kitchen, Email: "ana@prueba.test"},
		"Ana (Gerencia)":           {Role: auth.TenantAdmin, Name: "Ana"},
		"Cliente":                  {Role: auth.Customer, Name: "Luis", Email: "luis@prueba.test"},
		"superAdmin":               {Role: auth.Superadmin, Email: "alguien@prueba.test"},
	} {
		if got := actor(&c); got != want {
			t.Errorf("actor = %q, se esperaba %q", got, want)
		}
	}
}
