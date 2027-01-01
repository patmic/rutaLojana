// Package api guarda las fotos, los modelos 3D y los recorridos 360 de cada negocio.
package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

type API struct {
	db     *db.DB
	tokens *auth.Tokens
	dir    string
	quota  int64
	// Una imagen a la vez: abrir una foto de 360 grados ocupa cientos de MB.
	turn chan struct{}
}

func New(d *db.DB, t *auth.Tokens, dir string, quota int64) *API {
	return &API{d, t, dir, quota, make(chan struct{}, 1)}
}

func (a *API) Routes(r chi.Router) {
	r.Method("GET", httpx.MediaPath+"{tenant}/{file}", httpx.Handler(a.serve))
	r.Route("/api/media", func(r chi.Router) {
		r.Use(a.tokens.Authenticate, auth.RequireTenant, auth.RequireManager)
		r.Method("GET", "/", httpx.Handler(a.list))
		r.Method("POST", "/", httpx.Handler(a.upload))
		r.Method("DELETE", "/{id}", httpx.Handler(a.remove))
	})
}

func (a *API) scope(r *http.Request) db.Scope {
	return db.Scope{TenantID: auth.Tenant(r), Actor: auth.From(r.Context()).Email}
}

type row struct {
	ID        string    `db:"file_id"`
	TenantID  string    `db:"tenant_id"`
	Kind      string    `db:"kind"`
	Title     string    `db:"title"`
	Extension string    `db:"extension"`
	Bytes     int64     `db:"bytes"`
	Width     *int      `db:"width"`
	Height    *int      `db:"height"`
	CreatedAt time.Time `db:"created_at"`
}

const cols = `file_id::text, tenant_id::text, kind, title, extension, bytes, width, height, created_at`

type File struct {
	ID        string    `json:"file_id"`
	Kind      string    `json:"kind"`
	Title     string    `json:"title"`
	URL       string    `json:"url"`
	SmallURL  *string   `json:"small_url"`
	Bytes     int64     `json:"bytes"`
	Width     *int      `json:"width"`
	Height    *int      `json:"height"`
	CreatedAt time.Time `json:"created_at"`
}

func (f row) public() File {
	base := httpx.MediaPath + f.TenantID + "/" + f.ID
	out := File{f.ID, f.Kind, f.Title, base + "." + f.Extension, nil, f.Bytes, f.Width, f.Height, f.CreatedAt}
	if f.Kind != "model" {
		small := base + "-s." + f.Extension
		out.SmallURL = &small
	}
	return out
}

func (a *API) list(w http.ResponseWriter, r *http.Request) error {
	out := struct {
		Files []File `json:"files"`
		Used  int64  `json:"used_bytes"`
		Limit int64  `json:"limit_bytes"`
	}{Files: []File{}, Limit: a.quota}
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		rows, err := db.List[row](r.Context(), tx, `SELECT `+cols+` FROM media.files WHERE $1 = '' OR kind = $1 ORDER BY created_at DESC LIMIT 300`,
			r.URL.Query().Get("kind"))
		for _, f := range rows {
			out.Files = append(out.Files, f.public())
		}
		if err != nil {
			return err
		}
		out.Used, err = used(r.Context(), tx)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func used(ctx context.Context, tx pgx.Tx) (n int64, err error) {
	err = tx.QueryRow(ctx, `SELECT coalesce(sum(bytes), 0)::bigint FROM media.files`).Scan(&n)
	return n, err
}

var limits = map[string]int64{"photo": 20 << 20, "model": 25 << 20, "panorama": 40 << 20}

func (a *API) upload(w http.ResponseWriter, r *http.Request) error {
	kind, title := r.URL.Query().Get("kind"), strings.TrimSpace(r.URL.Query().Get("title"))
	limit, ok := limits[kind]
	if !ok || len(title) > 120 {
		return httpx.Invalid("El archivo debe ser una foto, un modelo 3D o una foto de 360 grados.")
	}
	_ = http.NewResponseController(w).SetReadDeadline(time.Now().Add(3 * time.Minute))
	raw, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, limit))
	var big *http.MaxBytesError
	if errors.As(err, &big) {
		return httpx.NewError(http.StatusRequestEntityTooLarge, "too_large", "El archivo puede pesar hasta "+strconv.FormatInt(limit>>20, 10)+" MB.")
	}
	if err != nil {
		return httpx.NewError(http.StatusBadRequest, "bad_request", "La subida se cortó. Intenta de nuevo.")
	}
	sum := sha256.Sum256(raw)
	hash := hex.EncodeToString(sum[:])

	select {
	case a.turn <- struct{}{}:
		defer func() { <-a.turn }()
	case <-r.Context().Done():
		return r.Context().Err()
	}
	files, err := process(kind, raw)
	if err != nil {
		return err
	}

	tenant := auth.Tenant(r)
	var saved row
	var written []string
	err = a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) error {
		ctx := r.Context()
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('media:' || $1::text, 0))`, tenant); err != nil {
			return err
		}
		// La misma foto otra vez: se devuelve la que ya estaba.
		saved, err = db.One[row](ctx, tx, `SELECT `+cols+` FROM media.files WHERE kind = $1 AND sha256 = $2`, kind, hash)
		if err == nil || !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		total, err := used(ctx, tx)
		if err != nil {
			return err
		}
		size := int64(len(files.main) + len(files.small))
		if total+size > a.quota {
			return httpx.NewError(http.StatusConflict, "quota_full", "Tu espacio está lleno. Borra archivos que ya no uses.")
		}
		if saved, err = db.One[row](ctx, tx, `INSERT INTO media.files (tenant_id, kind, title, extension, bytes, width, height, sha256, actor)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING `+cols,
			tenant, kind, title, files.extension, size, files.width, files.height, hash, auth.From(ctx).Email); err != nil {
			return err
		}
		// Se escribe antes de confirmar: una ficha sin archivo mostraría una foto rota.
		base := filepath.Join(a.dir, tenant, saved.ID)
		if err := write(base+"."+files.extension, files.main, &written); err != nil {
			return err
		}
		if files.small != nil {
			return write(base+"-s."+files.extension, files.small, &written)
		}
		return nil
	})
	if err != nil {
		for _, p := range written {
			_ = os.Remove(p)
		}
		return err
	}
	httpx.JSON(w, http.StatusCreated, saved.public())
	return nil
}

func write(path string, data []byte, written *[]string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	*written = append(*written, path)
	return os.WriteFile(path, data, 0o644)
}

func (a *API) remove(w http.ResponseWriter, r *http.Request) error {
	var f row
	err := a.db.Tx(r.Context(), a.scope(r), func(tx pgx.Tx) (err error) {
		f, err = db.One[row](r.Context(), tx, `DELETE FROM media.files WHERE file_id = $1 RETURNING `+cols, chi.URLParam(r, "id"))
		return err
	})
	if err != nil {
		return err
	}
	base := filepath.Join(a.dir, f.TenantID, f.ID)
	for _, p := range []string{base + "." + f.Extension, base + "-s." + f.Extension, base + "-m." + f.Extension} {
		if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
			slog.WarnContext(r.Context(), "quedó un archivo sin ficha", "path", p, "error", err.Error())
		}
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// ---- Entrega -----------------------------------------------------------------------

var fileRe = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(-[sm])?\.(jpg|png|glb)$`)

var mimes = map[string]string{".jpg": "image/jpeg", ".png": "image/png", ".glb": "model/gltf-binary"}

// medium deja hecha la versión del ancho de un celular la primera vez que alguien la pide: así
// también la tienen las fotos que se subieron antes de que existiera.
func (a *API) medium(ctx context.Context, from, to string) error {
	select {
	case a.turn <- struct{}{}:
		defer func() { <-a.turn }()
	case <-ctx.Done():
		return ctx.Err()
	}
	// Mientras esperaba el turno la pudo hacer otra petición.
	if _, err := os.Stat(to); err == nil {
		return nil
	}
	raw, err := os.ReadFile(from)
	if errors.Is(err, os.ErrNotExist) {
		return httpx.NotFound("No existe ese archivo.")
	}
	if err != nil {
		return err
	}
	out, err := phoneSize(raw, strings.TrimPrefix(filepath.Ext(from), "."))
	if err != nil {
		return err
	}
	// Con otro nombre hasta terminar: nadie recibe media foto.
	if err := os.WriteFile(to+".tmp", out, 0o644); err != nil {
		return err
	}
	return os.Rename(to+".tmp", to)
}

// serve entrega un archivo público. La dirección lleva un identificador que nunca
// se reutiliza, así que el navegador puede guardarlo para siempre.
func (a *API) serve(w http.ResponseWriter, r *http.Request) error {
	tenant, name := chi.URLParam(r, "tenant"), chi.URLParam(r, "file")
	missing := httpx.NotFound("No existe ese archivo.")
	if !httpx.ValidTenantID(tenant) || !fileRe.MatchString(name) {
		return missing
	}
	path := filepath.Join(a.dir, tenant, name)
	f, err := os.Open(path)
	if main, ok := strings.CutSuffix(strings.TrimSuffix(name, filepath.Ext(name)), "-m"); ok && errors.Is(err, os.ErrNotExist) {
		if err := a.medium(r.Context(), filepath.Join(a.dir, tenant, main+filepath.Ext(name)), path); err != nil {
			return err
		}
		f, err = os.Open(path)
	}
	if errors.Is(err, os.ErrNotExist) {
		return missing
	}
	if err != nil {
		return err
	}
	defer f.Close()
	h := w.Header()
	h.Set("Content-Type", mimes[filepath.Ext(name)])
	h.Set("Cache-Control", "public, max-age=31536000, immutable")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
	http.ServeContent(w, r, "", time.Time{}, f)
	return nil
}
