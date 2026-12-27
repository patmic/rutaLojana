package api

import (
	"html/template"
	"net/http"
	"net/url"
	"strings"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// Los negocios se comparten por WhatsApp. Su robot no ejecuta JavaScript: edge le
// entrega esta página, con el nombre y la foto, en lugar de la aplicación.
var previewPage = template.Must(template.New("preview").Parse(`<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>{{.Name}}</title>
<meta name="description" content="{{.Text}}">
<meta property="og:type" content="website">
<meta property="og:locale" content="es_EC">
<meta property="og:site_name" content="Ruta Lojana">
<meta property="og:title" content="{{.Name}}">
<meta property="og:description" content="{{.Text}}">
{{if .URL}}<meta property="og:url" content="{{.URL}}">
{{end}}{{if .Image}}<meta property="og:image" content="{{.Image}}">
<meta name="twitter:card" content="summary_large_image">
{{end}}</head>
<body><h1>{{.Name}}</h1><p>{{.Text}}</p></body>
</html>
`))

type previewData struct {
	Name  string  `db:"display_name"`
	Text  string  `db:"subtitle"`
	Photo *string `db:"image_url"`
	URL   string  `db:"-"`
	Image string  `db:"-"`
}

func (a *API) preview(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	id, host := q.Get("tenant"), strings.TrimPrefix(strings.ToLower(q.Get("host")), "www.")
	var p previewData
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) (err error) {
		p, err = db.One[previewData](r.Context(), tx, `SELECT t.display_name,
			coalesce(nullif(c.content #>> '{hero,subtitle}', ''), c.content #>> '{hero,title}', '') AS subtitle, c.content #>> '{hero,image_url}' AS image_url
			FROM tenancy.tenants t JOIN tenancy.tenant_configs c USING (tenant_id)
			WHERE t.status = 'active' AND (t.tenant_id = $1 OR ($2 <> '' AND t.domain = $2))`, id, host)
		return err
	})
	if err != nil {
		return err
	}
	// Las direcciones deben ser completas, y solo edge sabe cómo se abrió la página.
	if base, err := url.Parse(q.Get("base")); err == nil && (base.Scheme == "https" || base.Scheme == "http") && base.Host != "" {
		origin := base.Scheme + "://" + base.Host
		p.URL = origin + base.Path
		if p.Photo != nil {
			p.Image = previewImage(origin, *p.Photo)
		}
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=600")
	return previewPage.Execute(w, p)
}

// previewImage usa la versión liviana de una foto subida: WhatsApp descarta las pesadas.
func previewImage(origin, photo string) string {
	if !strings.HasPrefix(photo, httpx.MediaPath) {
		return photo
	}
	for _, ext := range []string{".jpg", ".png"} {
		if name, ok := strings.CutSuffix(photo, ext); ok {
			photo = name + "-s" + ext
		}
	}
	return origin + photo
}
