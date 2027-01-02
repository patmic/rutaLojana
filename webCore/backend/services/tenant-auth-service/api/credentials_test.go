package api

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLinkMail(t *testing.T) {
	subject, body := linkMail("https://app.ejemplo.com/", "abc", "El Fogón", false)
	if !strings.Contains(subject, "Acepta") || !strings.Contains(body, "https://app.ejemplo.com/#/aceptar/abc\n") || !strings.Contains(body, "El Fogón") {
		t.Errorf("correo de aceptación: %q %q", subject, body)
	}
	if subject, _ := linkMail("http://localhost:4100", "abc", "Ruta Lojana", true); !strings.Contains(subject, "contraseña") {
		t.Errorf("correo para elegir contraseña: %q", subject)
	}
}

// Se rechaza antes de tocar la base o enviar un correo.
func TestRegisterValidates(t *testing.T) {
	for _, body := range []string{
		`{"email":"ana@ejemplo.test","password":"corta"}`,
		`{"email":"no-es-correo","password":"suficiente"}`,
		`{"email":"ana@ejemplo.test","password":"` + strings.Repeat("x", 73) + `"}`,
	} {
		r := httptest.NewRequest("POST", "/api/auth/customer/register", strings.NewReader(body))
		if err := (&API{}).registerCustomer(httptest.NewRecorder(), r); err == nil {
			t.Errorf("aceptó %s", body)
		}
	}
}
