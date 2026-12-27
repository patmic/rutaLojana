package api

import (
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func TestGoogleVerify(t *testing.T) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	fetched := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fetched++
		w.Header().Set("Cache-Control", "public, max-age=600")
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": "uno", "kty": "RSA",
			"n": base64.RawURLEncoding.EncodeToString(key.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(key.E)).Bytes()),
		}}})
	}))
	real := googleCerts
	googleCerts = srv.URL
	t.Cleanup(func() { googleCerts = real; srv.Close() })

	claims := func(change func(jwt.MapClaims)) jwt.MapClaims {
		c := jwt.MapClaims{
			"iss": "https://accounts.google.com", "aud": "ruta", "sub": "1",
			"exp": time.Now().Add(time.Hour).Unix(), "email": "ana@gmail.com", "email_verified": true, "name": "Ana",
		}
		if change != nil {
			change(c)
		}
		return c
	}
	sign := func(m jwt.SigningMethod, k any, kid string, c jwt.MapClaims) string {
		token := jwt.NewWithClaims(m, c)
		token.Header["kid"] = kid
		raw, err := token.SignedString(k)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
	rs := jwt.SigningMethodRS256
	g := NewGoogle(" ruta ")

	c, err := g.verify(t.Context(), sign(rs, key, "uno", claims(nil)))
	if err != nil || c.Email != "ana@gmail.com" || c.Name != "Ana" {
		t.Fatalf("un token correcto debe valer: %v %+v", err, c)
	}
	for name, raw := range map[string]string{
		"otra app":       sign(rs, key, "uno", claims(func(c jwt.MapClaims) { c["aud"] = "otra" })),
		"otro emisor":    sign(rs, key, "uno", claims(func(c jwt.MapClaims) { c["iss"] = "https://malo.example" })),
		"vencido":        sign(rs, key, "uno", claims(func(c jwt.MapClaims) { c["exp"] = time.Now().Add(-time.Hour).Unix() })),
		"sin plazo":      sign(rs, key, "uno", claims(func(c jwt.MapClaims) { delete(c, "exp") })),
		"otra firma":     sign(rs, other, "uno", claims(nil)),
		"clave ajena":    sign(rs, other, "dos", claims(nil)),
		"firma simple":   sign(jwt.SigningMethodHS256, []byte("ruta"), "uno", claims(nil)),
		"sin firma":      sign(jwt.SigningMethodNone, jwt.UnsafeAllowNoneSignatureType, "uno", claims(nil)),
		"no es un token": "hola",
	} {
		if _, err := g.verify(t.Context(), raw); err == nil {
			t.Errorf("%s: no debe valer", name)
		}
	}
	if fetched != 1 {
		t.Errorf("las claves se leyeron %d veces, esperaba 1", fetched)
	}

	srv.Close()
	if _, err := NewGoogle("ruta").verify(t.Context(), sign(rs, key, "uno", claims(nil))); !errors.Is(err, errGoogleKeys) {
		t.Errorf("sin claves debe avisar que Google no responde: %v", err)
	}
}

func TestGoogleOwnsEmail(t *testing.T) {
	for _, c := range []struct {
		claims googleClaims
		want   bool
	}{
		{googleClaims{Email: "ana@gmail.com", Verified: true}, true},
		{googleClaims{Email: "ana@gmail.com"}, false},
		{googleClaims{Email: "ana@empresa.ec", Verified: true, Domain: "empresa.ec"}, true},
		{googleClaims{Email: "ana@empresa.ec", Verified: true}, false},
		{googleClaims{Email: "ana@nogmail.com", Verified: true}, false},
	} {
		if got := c.claims.ownsEmail(); got != c.want {
			t.Errorf("%+v: obtuve %v", c.claims, got)
		}
	}
}
