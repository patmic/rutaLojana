// Package db abre el pool y ejecuta cada operación con el contexto que usa RLS.
package db

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"localidad/backend/shared/config"
)

type DB struct{ Pool *pgxpool.Pool }

func Open(ctx context.Context) *DB {
	pool, err := pgxpool.New(ctx, config.Must("DATABASE_URL"))
	if err == nil {
		ping, cancel := context.WithTimeout(ctx, 10*time.Second)
		defer cancel()
		err = pool.Ping(ping)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "no se pudo conectar a PostgreSQL:", err)
		os.Exit(1)
	}
	return &DB{pool}
}

func (d *DB) Health(ctx context.Context) error { return d.Pool.Ping(ctx) }

// Scope define qué filas ve la transacción. Vacío, ninguna. CustomerID deja ver
// lo de ese cliente en todos los negocios, y va sin TenantID.
type Scope struct {
	TenantID   string
	CustomerID string
	Superadmin bool
	Actor      string
	// Places limita al equipo a sus locales. Vacío, todos.
	Places []string
}

// Tx abre una transacción, fija el contexto de RLS solo para ella y ejecuta fn.
func (d *DB) Tx(ctx context.Context, s Scope, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, d.Pool, func(tx pgx.Tx) error {
		role := ""
		if s.Superadmin {
			role = "superadmin"
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true),
			set_config('app.role', $2, true), set_config('app.actor', $3, true),
			set_config('app.customer_id', $4, true), set_config('app.places', $5, true)`,
			s.TenantID, role, s.Actor, s.CustomerID, strings.Join(s.Places, ",")); err != nil {
			return err
		}
		return fn(tx)
	})
}

// List devuelve siempre un arreglo, nunca null, en el JSON.
func List[T any](ctx context.Context, tx pgx.Tx, sql string, args ...any) ([]T, error) {
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByName[T])
	if out == nil {
		out = []T{}
	}
	return out, err
}

func One[T any](ctx context.Context, tx pgx.Tx, sql string, args ...any) (T, error) {
	rows, err := tx.Query(ctx, sql, args...)
	if err != nil {
		var zero T
		return zero, err
	}
	return pgx.CollectExactlyOneRow(rows, pgx.RowToStructByName[T])
}
