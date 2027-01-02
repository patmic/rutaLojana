package api

import (
	"strings"
	"testing"
)

func TestPreviewImage(t *testing.T) {
	const origin = "https://app.ejemplo.com"
	for photo, want := range map[string]string{
		"/api/media/files/cafe/a1.jpg": origin + "/api/media/files/cafe/a1-s.jpg",
		"/api/media/files/cafe/a1.png": origin + "/api/media/files/cafe/a1-s.png",
		"https://fotos.ejemplo/a.jpg":  "https://fotos.ejemplo/a.jpg",
	} {
		if got := previewImage(origin, photo); got != want {
			t.Errorf("%s: obtuve %s, esperaba %s", photo, got, want)
		}
	}
}

func TestPreviewEscapes(t *testing.T) {
	var out strings.Builder
	if err := previewPage.Execute(&out, previewData{Name: `Café "La Uno" <script>`, Text: "Hola", Image: `x"><script>`}); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(out.String(), "<script>") {
		t.Error("el nombre del negocio no puede agregar código a la página")
	}
}
