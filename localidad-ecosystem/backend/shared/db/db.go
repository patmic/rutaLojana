// Package db abre el pool y ejecuta cada operación con el contexto que usa RLS.
package db

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"localidad/backend/shared/config"
	"localidad/backend/shared/httpx"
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

// Scope define qué filas ve la transacción. Sin negocio ni Superadmin, ninguna.
type Scope struct {
	TenantID   string
	Superadmin bool
	Actor      string
}

// Tx abre una transacción, fija el contexto de RLS solo para ella y ejecuta fn.
func (d *DB) Tx(ctx context.Context, s Scope, fn func(pgx.Tx) error) error {
	return pgx.BeginFunc(ctx, d.Pool, func(tx pgx.Tx) error {
		role := ""
		if s.Superadmin {
			role = "superadmin"
		}
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true),
			set_config('app.role', $2, true), set_config('app.actor', $3, true)`, s.TenantID, role, s.Actor); err != nil {
			return err
		}
		return fn(tx)
	})
}

// CustomerBlocked dice si el negocio de la transacción bloqueó a ese cliente. Se consulta
// en cada operación porque la sesión del cliente sigue vigente después del bloqueo.
func CustomerBlocked(ctx context.Context, tx pgx.Tx, customerID string) (blocked bool, err error) {
	err = tx.QueryRow(ctx, `SELECT app.customer_blocked($1::uuid)`, customerID).Scan(&blocked)
	return blocked, err
}

func RequireNotBlocked(ctx context.Context, tx pgx.Tx, customerID string) error {
	blocked, err := CustomerBlocked(ctx, tx, customerID)
	if err == nil && blocked {
		return httpx.NewError(http.StatusForbidden, "customer_blocked", "Este negocio no recibe pedidos ni reservas de tu cuenta. Comunícate con el local.")
	}
	return err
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
