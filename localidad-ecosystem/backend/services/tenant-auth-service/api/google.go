package api

import (
	"context"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/httpx"
)

// googleCerts publica las claves con las que Google firma sus tokens.
var googleCerts = "https://www.googleapis.com/oauth2/v3/certs"

var errGoogleKeys = errors.New("no se pudieron leer las claves de Google")

type googleClaims struct {
	Email    string `json:"email"`
	Verified bool   `json:"email_verified"`
	Name     string `json:"name"`
	// Organización de Google Workspace que administra el correo.
	Domain string `json:"hd"`
	jwt.RegisteredClaims
}

// ownsEmail dice si Google administra ese correo. En los demás solo lo comprobó
// al crear la cuenta, y hoy puede ser de otra persona.
func (c googleClaims) ownsEmail() bool {
	return c.Verified && (strings.HasSuffix(strings.ToLower(c.Email), "@gmail.com") || c.Domain != "")
}

// Google comprueba los tokens del botón "Continuar con Google". Sin ClientID, esa
// forma de entrar está apagada.
type Google struct {
	ClientID string
	http     *http.Client

	mu        sync.Mutex
	keys      map[string]*rsa.PublicKey
	expires   time.Time
	fetchedAt time.Time
}

func NewGoogle(clientID string) *Google {
	return &Google{ClientID: strings.TrimSpace(clientID), http: &http.Client{Timeout: 5 * time.Second}}
}

func (g *Google) verify(ctx context.Context, credential string) (googleClaims, error) {
	var c googleClaims
	_, err := jwt.ParseWithClaims(credential, &c, func(t *jwt.Token) (any, error) {
		kid, _ := t.Header["kid"].(string)
		return g.key(ctx, kid)
	}, jwt.WithValidMethods([]string{"RS256"}), jwt.WithAudience(g.ClientID),
		jwt.WithExpirationRequired(), jwt.WithLeeway(30*time.Second))
	if err != nil {
		return c, err
	}
	if c.Issuer != "https://accounts.google.com" && c.Issuer != "accounts.google.com" {
		return c, jwt.ErrTokenInvalidIssuer
	}
	return c, nil
}

// key busca la clave guardada. Google las cambia: se leen de nuevo al vencer o si
// llega una desconocida, pero no más de una vez por minuto por esto último.
func (g *Google) key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := time.Now()
	k := g.keys[kid]
	if now.After(g.expires) || (k == nil && now.Sub(g.fetchedAt) > time.Minute) {
		if err := g.fetch(ctx); err != nil {
			return nil, fmt.Errorf("%w: %w", errGoogleKeys, err)
		}
		k = g.keys[kid]
	}
	if k == nil {
		return nil, errors.New("clave desconocida")
	}
	return k, nil
}

var maxAgeRe = regexp.MustCompile(`max-age=(\d+)`)

func (g *Google) fetch(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, googleCerts, nil)
	if err != nil {
		return err
	}
	res, err := g.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("respuesta %d", res.StatusCode)
	}
	var set struct {
		Keys []struct{ Kid, Kty, N, E string }
	}
	if err := json.NewDecoder(res.Body).Decode(&set); err != nil {
		return err
	}
	keys := map[string]*rsa.PublicKey{}
	for _, k := range set.Keys {
		n, errN := base64.RawURLEncoding.DecodeString(k.N)
		e, errE := base64.RawURLEncoding.DecodeString(k.E)
		if k.Kty != "RSA" || errN != nil || errE != nil {
			continue
		}
		keys[k.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: int(new(big.Int).SetBytes(e).Int64())}
	}
	if len(keys) == 0 {
		return errors.New("no llegó ninguna clave")
	}
	age := time.Hour
	if m := maxAgeRe.FindStringSubmatch(res.Header.Get("Cache-Control")); m != nil {
		if s, err := strconv.Atoi(m[1]); err == nil {
			age = min(time.Duration(s)*time.Second, 24*time.Hour)
		}
	}
	g.keys, g.fetchedAt, g.expires = keys, time.Now(), time.Now().Add(age)
	return nil
}

type googleSettings struct {
	ClientID string `json:"client_id"`
}

// googleConfig dice a la app si muestra el botón. El identificador es público
// y va en /api/public para que verlo no gaste intentos de entrar.
func (a *API) googleConfig(w http.ResponseWriter, _ *http.Request) error {
	httpx.JSON(w, http.StatusOK, googleSettings{a.google.ClientID})
	return nil
}

// googleLogin inicia sesión con la cuenta de Google. Es la misma cuenta que la del
// código: las une el correo. La primera vez pide el celular.
func (a *API) googleLogin(w http.ResponseWriter, r *http.Request) error {
	if a.google.ClientID == "" {
		return httpx.NewError(http.StatusNotFound, "not_found", "El ingreso con Google está apagado.")
	}
	var in struct {
		Credential string `json:"credential"`
		Name       string `json:"name"`
		Phone      string `json:"phone"`
	}
	if err := httpx.Decode(r, &in); err != nil {
		return err
	}
	g, err := a.google.verify(r.Context(), in.Credential)
	if errors.Is(err, errGoogleKeys) {
		slog.ErrorContext(r.Context(), "no se pudo comprobar el ingreso con Google", "error", err.Error())
		return httpx.NewError(http.StatusBadGateway, "google_unavailable", "No pudimos comprobar tu cuenta con Google. Entra con un código a tu correo.")
	}
	email := strings.ToLower(strings.TrimSpace(g.Email))
	if err != nil || !validEmail(email) {
		return httpx.NewError(http.StatusUnauthorized, "invalid_google", "Tu ingreso con Google no es válido o ya venció. Intenta de nuevo.")
	}
	if !g.ownsEmail() {
		return httpx.NewError(http.StatusConflict, "email_code_required", "Confirma este correo con un código para entrar.")
	}
	if strings.TrimSpace(in.Name) == "" {
		in.Name = g.Name
	}
	tenantID := r.Header.Get(httpx.TenantHeader)
	return respond(a, w, r, asSuper, http.StatusOK, func(ctx context.Context, tx pgx.Tx) (tokenResponse, error) {
		if tenantID != "" {
			if err := requireActive(ctx, tx, tenantID); err != nil {
				return tokenResponse{}, err
			}
		}
		c, err := findOrCreateCustomer(ctx, tx, email, in.Name, in.Phone)
		if err != nil {
			return tokenResponse{}, err
		}
		if tenantID != "" {
			if _, err := visit(ctx, tx, tenantID, c.ID); err != nil {
				return tokenResponse{}, err
			}
		}
		return a.customerSession(c)
	})
}
