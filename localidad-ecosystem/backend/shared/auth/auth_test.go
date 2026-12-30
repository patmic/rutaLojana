package auth

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"localidad/backend/shared/httpx"
)

const secret = "secreto-de-prueba-de-32-caracteres"

func TestTenantAccess(t *testing.T) {
	tokens := NewTokens(secret, "prueba")
	issue := func(k *Tokens, c Claims, ttl time.Duration) string {
		raw, err := k.Issue(c, ttl)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	jobs := httpx.Trace(tokens.Authenticate(RequireTenant(RequireStaff(RequireJob(Dispatch)(http.HandlerFunc(
		func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) }))))))
	for job, want := range map[string]int{Dispatch: 200, Floor: 403, Kitchen: 403, "": 403} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Authorization", "Bearer "+issue(tokens, Claims{Role: TenantStaff, TenantID: "el-fogon", Job: job}, time.Hour))
		r.Header.Set("X-Tenant-ID", "el-fogon")
		w := httptest.NewRecorder()
		jobs.ServeHTTP(w, r)
		if w.Code != want {
			t.Errorf("puesto %q: esperaba %d, obtuve %d", job, want, w.Code)
		}
	}
	// Quien cubre varios puestos suma sus permisos, y un token recién vencido solo sirve para renovarse.
	both := issue(tokens, Claims{Role: TenantStaff, TenantID: "el-fogon", Job: Floor, OtherJobs: []string{Dispatch}}, time.Hour)
	other := issue(tokens, Claims{Role: TenantStaff, TenantID: "el-fogon", Job: Floor, OtherJobs: []string{Kitchen}}, time.Hour)
	old := issue(tokens, Claims{Role: TenantStaff, TenantID: "el-fogon", Job: Dispatch}, -time.Hour)
	renew := httpx.Trace(tokens.AuthenticateLate(2 * time.Hour)(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })))
	for _, tc := range []struct {
		name, token string
		h           http.Handler
		want        int
	}{
		{"cubre despacho", both, jobs, 200},
		{"cubre otra cosa", other, jobs, 403},
		{"vencido no trabaja", old, jobs, 401},
		{"vencido se renueva", old, renew, 200},
		{"vencido hace mucho", issue(tokens, Claims{Role: TenantStaff}, -3*time.Hour), renew, 401},
		{"vencido con otra firma", issue(NewTokens(secret+"x", "prueba"), Claims{Role: TenantStaff}, -time.Hour), renew, 401},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		r.Header.Set("Authorization", "Bearer "+tc.token)
		r.Header.Set("X-Tenant-ID", "el-fogon")
		w := httptest.NewRecorder()
		tc.h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%s: esperaba %d, obtuve %d", tc.name, tc.want, w.Code)
		}
	}
	none, _ := jwt.NewWithClaims(jwt.SigningMethodNone, Claims{Role: Superadmin}).SignedString(jwt.UnsafeAllowNoneSignatureType)
	ok := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })
	h := httpx.Trace(tokens.Authenticate(RequireTenant(RequireManager(ok))))

	for _, tc := range []struct {
		name, token, tenant string
		want                int
	}{
		{"su negocio", issue(tokens, Claims{Role: TenantAdmin, TenantID: "el-fogon"}, time.Hour), "el-fogon", 200},
		{"otro negocio", issue(tokens, Claims{Role: TenantAdmin, TenantID: "el-fogon"}, time.Hour), "tamal-lojano", 403},
		{"superAdmin en cualquiera", issue(tokens, Claims{Role: Superadmin}, time.Hour), "tamal-lojano", 200},
		{"cliente no administra", issue(tokens, Claims{Role: Customer, TenantID: "el-fogon"}, time.Hour), "el-fogon", 403},
		{"sin negocio", issue(tokens, Claims{Role: Superadmin}, time.Hour), "", 400},
		{"vencido", issue(tokens, Claims{Role: Superadmin}, -time.Minute), "el-fogon", 401},
		{"otra firma", issue(NewTokens(secret+"x", "prueba"), Claims{Role: Superadmin}, time.Hour), "el-fogon", 401},
		{"algoritmo none", none, "el-fogon", 401},
		{"sin token", "", "el-fogon", 401},
	} {
		r := httptest.NewRequest("GET", "/", nil)
		if tc.token != "" {
			r.Header.Set("Authorization", "Bearer "+tc.token)
		}
		r.Header.Set("X-Tenant-ID", tc.tenant)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%s: esperaba %d, obtuve %d", tc.name, tc.want, w.Code)
		}
	}
}
