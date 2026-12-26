package api

import (
	"regexp"
	"slices"
	"strings"

	"localidad/backend/shared/httpx"
)

// Theme se valida campo por campo porque termina convertido en CSS dentro del
// navegador de los visitantes.
type Theme struct {
	DataTheme string `json:"dataTheme"`
	Colors    Colors `json:"colors"`
	Fonts     struct {
		Heading string `json:"heading"`
		Body    string `json:"body"`
	} `json:"fonts"`
	Radius string `json:"radius"`
	Motion struct {
		Preset     string  `json:"preset"`
		DurationMs int     `json:"durationMs"`
		Scroll     string  `json:"scroll"`
		Lottie     *string `json:"lottie"`
	} `json:"motion"`
}

type Colors struct {
	Primary    string `json:"primary"`
	OnPrimary  string `json:"onPrimary"`
	Accent     string `json:"accent"`
	Background string `json:"background"`
	Surface    string `json:"surface"`
	Text       string `json:"text"`
	Muted      string `json:"muted"`
	Border     string `json:"border"`
}

type Content struct {
	Hero struct {
		Title    string `json:"title"`
		Subtitle string `json:"subtitle"`
	} `json:"hero"`
}

var (
	phoneRe  = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)
	colorRe  = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	fontRe   = regexp.MustCompile(`^[A-Za-z0-9 ]{2,40}$`)
	radiusRe = regexp.MustCompile(`^[0-9](\.[0-9]{1,3})?rem$`)
)

func (t Theme) validate() error {
	for _, c := range []string{t.Colors.Primary, t.Colors.OnPrimary, t.Colors.Accent, t.Colors.Background,
		t.Colors.Surface, t.Colors.Text, t.Colors.Muted, t.Colors.Border} {
		if !colorRe.MatchString(c) {
			return httpx.Invalid("Cada color debe tener el formato #RRGGBB.")
		}
	}
	if !fontRe.MatchString(t.Fonts.Heading) || !fontRe.MatchString(t.Fonts.Body) {
		return httpx.Invalid("La tipografía no es válida.")
	}
	if !radiusRe.MatchString(t.Radius) {
		return httpx.Invalid("El redondeo no es válido.")
	}
	if !slices.Contains([]string{"gastronomia", "parrilla", "cafeteria"}, t.DataTheme) ||
		!slices.Contains([]string{"suave", "energico", "sutil"}, t.Motion.Preset) ||
		!slices.Contains([]string{"fade", "fade-up", "parallax"}, t.Motion.Scroll) ||
		t.Motion.DurationMs < 0 || t.Motion.DurationMs > 2000 {
		return httpx.Invalid("La animación o el tema no son válidos.")
	}
	if t.Motion.Lottie != nil && !strings.HasPrefix(*t.Motion.Lottie, "https://") {
		return httpx.Invalid("La animación Lottie debe ser una dirección https.")
	}
	return nil
}

func (c Content) validate() error {
	if strings.TrimSpace(c.Hero.Title) == "" || len(c.Hero.Title) > 120 || len(c.Hero.Subtitle) > 240 {
		return httpx.Invalid("La portada necesita un título de hasta 120 caracteres y un subtítulo de hasta 240.")
	}
	return nil
}
