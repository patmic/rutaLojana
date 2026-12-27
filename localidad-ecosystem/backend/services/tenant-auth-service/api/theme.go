package api

import (
	"net/url"
	"regexp"
	"slices"
	"strings"

	"localidad/backend/shared/httpx"
)

// Theme se valida campo por campo porque termina convertido en CSS dentro del
// navegador de los visitantes.
type Theme struct {
	DataTheme string `json:"dataTheme"`
	Scene     string `json:"scene,omitempty"` // dibujo animado de la portada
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
		Title       string  `json:"title"`
		Subtitle    string  `json:"subtitle"`
		ImageURL    *string `json:"image_url,omitempty"`
		ImageCredit string  `json:"image_credit,omitempty"`
	} `json:"hero"`
	About  string  `json:"about,omitempty"`
	Notice string  `json:"notice,omitempty"` // aviso al pie, como "Demo preparada para…"
	Social *Social `json:"social,omitempty"`
}

type Social struct {
	Instagram string `json:"instagram,omitempty"`
	Facebook  string `json:"facebook,omitempty"`
	Tiktok    string `json:"tiktok,omitempty"`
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
	if !slices.Contains([]string{"gastronomia", "parrilla", "cafeteria", "mirador", "dulceria", "mesa"}, t.DataTheme) ||
		!slices.Contains([]string{"", "montanas", "brasas", "vapor", "noche", "azucar", "mantel"}, t.Scene) ||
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

func (c *Content) validate() (err error) {
	if strings.TrimSpace(c.Hero.Title) == "" || len(c.Hero.Title) > 120 || len(c.Hero.Subtitle) > 240 {
		return httpx.Invalid("La portada necesita un título de hasta 120 caracteres y un subtítulo de hasta 240.")
	}
	if c.Hero.ImageURL, err = httpx.AssetURL(c.Hero.ImageURL); err != nil {
		return err
	}
	if len(c.Hero.ImageCredit) > 200 || len(c.About) > 1200 || len(c.Notice) > 300 {
		return httpx.Invalid("La historia del negocio admite hasta 1200 caracteres.")
	}
	if c.Social != nil {
		for host, link := range map[string]string{"instagram.com": c.Social.Instagram, "facebook.com": c.Social.Facebook, "tiktok.com": c.Social.Tiktok} {
			u, err := url.Parse(link)
			if link != "" && (err != nil || u.Scheme != "https" || (u.Host != host && !strings.HasSuffix(u.Host, "."+host))) {
				return httpx.Invalid("Pega el enlace completo de la red social, por ejemplo https://www." + host + "/tu-negocio.")
			}
		}
	}
	return nil
}
