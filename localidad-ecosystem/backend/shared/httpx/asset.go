package httpx

import (
	"net/url"
	"strings"
)

// MediaPath es la ruta pública de los archivos que sube cada negocio.
const MediaPath = "/api/media/files/"

// AssetURL valida la dirección de una foto, un modelo 3D o un recorrido: un
// archivo propio o uno externo. Una dirección vacía se guarda como NULL.
func AssetURL(s *string) (*string, error) {
	if s == nil || *s == "" {
		return nil, nil
	}
	u, err := url.Parse(*s)
	own := err == nil && u.Host == "" && u.Scheme == "" && strings.HasPrefix(*s, MediaPath) && !strings.Contains(*s, "..")
	external := err == nil && u.Host != "" && (u.Scheme == "https" || u.Scheme == "http")
	if len(*s) > 500 || !(own || external) {
		return nil, Invalid("Sube el archivo o escribe una dirección que empiece con https.")
	}
	return s, nil
}
