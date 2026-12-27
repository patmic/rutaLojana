package api

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/jackc/pgx/v5"

	"localidad/backend/shared/auth"
	"localidad/backend/shared/db"
	"localidad/backend/shared/httpx"
)

// La demanda son cuentas por hora: qué se mira, se busca y se pide. No guarda
// quién fue, así que sirve al negocio sin seguir a las personas.

var demandKinds = []string{"visit", "product", "cart", "search", "search_empty", "reserve", "loyalty", "directions", "whatsapp"}

const (
	maxDemand     = 50   // por envío
	maxDemandKeys = 3000 // por negocio y día: nadie puede llenar la base con palabras inventadas
)

type demandEvent struct {
	Kind string `json:"kind"`
	Key  string `json:"key"`
}

// demandKey limpia lo buscado y descarta lo que parece un dato personal, como un
// correo o un teléfono escritos por error en el buscador.
func demandKey(e demandEvent) (string, bool) {
	key := clip(strings.Join(strings.Fields(e.Key), " "), 60)
	digits := 0
	for _, r := range key {
		if unicode.IsDigit(r) {
			digits++
		}
	}
	if strings.Contains(key, "@") || digits > 5 {
		return "", false
	}
	switch e.Kind {
	case "search", "search_empty":
		key = strings.ToLower(key)
		return key, len([]rune(key)) >= 3
	case "product", "cart":
		return key, key != ""
	}
	return "", true
}

func (a *API) ingestDemand(w http.ResponseWriter, r *http.Request) error {
	body, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, 16<<10))
	if err != nil {
		return httpx.NewError(http.StatusRequestEntityTooLarge, "too_large", "El lote es demasiado grande.")
	}
	var events []demandEvent
	if json.Unmarshal(body, &events) != nil || len(events) > maxDemand {
		return httpx.NewError(http.StatusBadRequest, "bad_request", "Se esperaba un arreglo de hasta 50 eventos.")
	}
	counts := map[demandEvent]int{}
	for _, e := range events {
		if key, ok := demandKey(e); ok && slices.Contains(demandKinds, e.Kind) {
			counts[demandEvent{e.Kind, key}]++
		}
	}
	tenant := null(clip(r.Header.Get(httpx.TenantHeader), 63))
	err = a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) error {
		batch := &pgx.Batch{}
		for e, n := range counts {
			batch.Queue(`INSERT INTO observability.demand AS d (tenant_id, day, hour, kind, key, total)
				SELECT $1, l::date, extract(hour FROM l)::int, $2, $3, $4 FROM (SELECT now() AT TIME ZONE 'America/Guayaquil' AS l) t
				WHERE $3 = '' OR (SELECT count(*) FROM observability.demand x WHERE x.tenant_id IS NOT DISTINCT FROM $1 AND x.day = l::date) < $5
				ON CONFLICT (tenant_id, day, hour, kind, key) DO UPDATE SET total = d.total + excluded.total`, tenant, e.Kind, e.Key, n, maxDemandKeys)
		}
		return tx.SendBatch(r.Context(), batch).Close()
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusAccepted, map[string]int{"accepted": len(counts)})
	return nil
}

type visitPoint struct {
	Day   string `json:"day" db:"day"`
	Total int    `json:"total" db:"total"`
}

type hourCount struct {
	Weekday int `json:"weekday" db:"weekday"` // 1 = lunes
	Hour    int `json:"hour" db:"hour"`
	Total   int `json:"total" db:"total"`
}

type productInterest struct {
	Name  string `json:"name" db:"name"`
	Views int    `json:"views" db:"views"`
	Carts int    `json:"carts" db:"carts"`
}

type searchTerm struct {
	Term  string `json:"term" db:"term"`
	Total int    `json:"total" db:"total"`
	Found bool   `json:"found" db:"found"`
}

type insightTotals struct {
	Visits       int `json:"visits" db:"visits"`
	Directions   int `json:"directions" db:"directions"`
	Whatsapp     int `json:"whatsapp" db:"whatsapp"`
	Reservations int `json:"reservations" db:"reservations"`
}

type insights struct {
	Days int `json:"days"`
	insightTotals
	Series   []visitPoint      `json:"series"`
	Hours    []hourCount       `json:"hours"`
	Products []productInterest `json:"products"`
	Searches []searchTerm      `json:"searches"`
}

func queryDays(r *http.Request) int {
	if n, err := strconv.Atoi(r.URL.Query().Get("days")); err == nil && n >= 1 && n <= 90 {
		return n
	}
	return 30
}

const demandPeriod = `WITH p AS (SELECT (now() AT TIME ZONE 'America/Guayaquil')::date - ($1::int - 1) AS first),
	d AS (SELECT x.* FROM observability.demand x, p WHERE x.day >= p.first) `

const seriesSQL = demandPeriod + `SELECT g::date::text AS day, coalesce(sum(d.total), 0)::int AS total
	FROM p, generate_series(p.first, p.first + ($1::int - 1), interval '1 day') g
	LEFT JOIN d ON d.day = g::date AND d.kind = 'visit' GROUP BY g ORDER BY g`
const hoursSQL = demandPeriod + `SELECT extract(isodow FROM day)::int AS weekday, hour, sum(total)::int AS total FROM d WHERE kind = 'visit' GROUP BY 1, 2 ORDER BY 1, 2`
const searchesSQL = demandPeriod + `SELECT key AS term, sum(total)::int AS total, bool_or(kind = 'search') AS found
	FROM d WHERE kind IN ('search', 'search_empty') GROUP BY key ORDER BY total DESC, term LIMIT 15`

func (a *API) getInsights(w http.ResponseWriter, r *http.Request) error {
	out := insights{Days: queryDays(r)}
	err := a.db.Tx(r.Context(), db.Scope{TenantID: auth.Tenant(r)}, func(tx pgx.Tx) (err error) {
		ctx := r.Context()
		if out.insightTotals, err = db.One[insightTotals](ctx, tx, demandPeriod+`SELECT coalesce(sum(total) FILTER (WHERE kind = 'visit'), 0)::int AS visits,
			coalesce(sum(total) FILTER (WHERE kind = 'directions'), 0)::int AS directions, coalesce(sum(total) FILTER (WHERE kind = 'whatsapp'), 0)::int AS whatsapp,
			coalesce(sum(total) FILTER (WHERE kind = 'reserve'), 0)::int AS reservations FROM d`, out.Days); err != nil {
			return err
		}
		if out.Series, out.Hours, out.Searches, err = common(ctx, tx, out.Days); err != nil {
			return err
		}
		out.Products, err = db.List[productInterest](ctx, tx, demandPeriod+`SELECT key AS name, coalesce(sum(total) FILTER (WHERE kind = 'product'), 0)::int AS views,
			coalesce(sum(total) FILTER (WHERE kind = 'cart'), 0)::int AS carts FROM d WHERE kind IN ('product', 'cart') GROUP BY key ORDER BY views DESC, carts DESC LIMIT 12`, out.Days)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}

func common(ctx context.Context, tx pgx.Tx, days int) (series []visitPoint, hours []hourCount, searches []searchTerm, err error) {
	if series, err = db.List[visitPoint](ctx, tx, seriesSQL, days); err != nil {
		return
	}
	if hours, err = db.List[hourCount](ctx, tx, hoursSQL, days); err != nil {
		return
	}
	searches, err = db.List[searchTerm](ctx, tx, searchesSQL, days)
	return
}

type businessDemand struct {
	TenantID   string `json:"tenant_id" db:"tenant_id"`
	Visits     int    `json:"visits" db:"visits"`
	Directions int    `json:"directions" db:"directions"`
	Whatsapp   int    `json:"whatsapp" db:"whatsapp"`
	Carts      int    `json:"carts" db:"carts"`
}

// getNetworkDemand suma toda la ruta. Las búsquedas sin resultado muestran qué
// negocios o platos faltan en Loja.
func (a *API) getNetworkDemand(w http.ResponseWriter, r *http.Request) error {
	out := struct {
		Days       int              `json:"days"`
		Visits     int              `json:"visits"`
		Series     []visitPoint     `json:"series"`
		Hours      []hourCount      `json:"hours"`
		Searches   []searchTerm     `json:"searches"`
		Businesses []businessDemand `json:"businesses"`
	}{Days: queryDays(r)}
	err := a.db.Tx(r.Context(), asSuper, func(tx pgx.Tx) (err error) {
		if out.Series, out.Hours, out.Searches, err = common(r.Context(), tx, out.Days); err != nil {
			return err
		}
		for _, p := range out.Series {
			out.Visits += p.Total
		}
		out.Businesses, err = db.List[businessDemand](r.Context(), tx, demandPeriod+`SELECT tenant_id, coalesce(sum(total) FILTER (WHERE kind = 'visit'), 0)::int AS visits,
			coalesce(sum(total) FILTER (WHERE kind = 'directions'), 0)::int AS directions, coalesce(sum(total) FILTER (WHERE kind = 'whatsapp'), 0)::int AS whatsapp,
			coalesce(sum(total) FILTER (WHERE kind = 'cart'), 0)::int AS carts FROM d WHERE tenant_id IS NOT NULL GROUP BY tenant_id ORDER BY visits DESC LIMIT 100`, out.Days)
		return err
	})
	if err != nil {
		return err
	}
	httpx.JSON(w, http.StatusOK, out)
	return nil
}
