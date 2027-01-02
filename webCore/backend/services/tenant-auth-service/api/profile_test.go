package api

import (
	"testing"

	"localidad/backend/shared/auth"
)

func TestApplyProfile(t *testing.T) {
	kitchen := auth.Kitchen
	for _, c := range []struct {
		name, role string
		job        *string
		profile    string
		wantRole   auth.Role
		wantJob    string
		fails      bool
	}{
		{"gerencia", "tenant_admin", nil, "gerencia", auth.TenantAdmin, "", false},
		{"gerencia que despacha", "tenant_admin", nil, "despacho", auth.TenantStaff, auth.Dispatch, false},
		{"cocina conserva su puesto", "tenant_staff", &kitchen, "despacho", auth.TenantStaff, auth.Kitchen, false},
		{"el equipo no es gerencia", "tenant_staff", &kitchen, "gerencia", "", "", true},
		{"superAdmin no cambia", "superadmin", nil, "despacho", auth.Superadmin, "", false},
		{"superAdmin con cualquier perfil", "superadmin", nil, "otro", auth.Superadmin, "", false},
		{"sin perfil", "tenant_admin", nil, "", auth.TenantAdmin, "", false},
		{"perfil desconocido", "tenant_admin", nil, "dueño", "", "", true},
	} {
		u := account{Role: c.role, Job: c.job}
		err := applyProfile(&u, c.profile)
		if (err != nil) != c.fails {
			t.Errorf("%s: error = %v", c.name, err)
		}
		if err != nil {
			continue
		}
		job := ""
		if u.Job != nil {
			job = *u.Job
		}
		if auth.Role(u.Role) != c.wantRole || job != c.wantJob {
			t.Errorf("%s: quedó %s %q", c.name, u.Role, job)
		}
	}
}

func TestRefreshKeepsProfile(t *testing.T) {
	u := account{Role: "tenant_admin"}
	if err := applyProfile(&u, currentProfile(&auth.Claims{Role: auth.TenantStaff, Job: auth.Dispatch})); err != nil || u.Role != "tenant_staff" {
		t.Errorf("al renovar, la gerencia que despacha quedó como %s (%v)", u.Role, err)
	}
}
