#!/bin/sh
# Sincroniza los roles, aplica las migraciones pendientes en orden y, si
# SEED_DEMO_DATA=true, carga los datos semilla. Se puede ejecutar varias veces.
set -eu

DIR=/database
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

echo "==> Roles"
run -f "$DIR/roles.sql"

run <<'SQL'
SET client_min_messages = warning;
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename   text PRIMARY KEY,
  checksum   text NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

apply() {
  name=${1#"$DIR/migrations/"}
  sum=$(sha256sum "$1" | cut -d' ' -f1)
  prev=$(run -At -c "SELECT checksum FROM public.schema_migrations WHERE filename = '$name'")
  if [ -z "$prev" ]; then
    echo "==> Aplicando $name"
    # El archivo y su registro van en la misma transacción: o entran los dos o ninguno.
    run --single-transaction -f "$1" \
      -c "INSERT INTO public.schema_migrations (filename, checksum) VALUES ('$name', '$sum')"
  elif [ "$prev" != "$sum" ]; then
    echo "ERROR: $name cambió después de aplicarse. Crea una migración nueva." >&2
    exit 1
  else
    echo "    $name ya estaba aplicada"
  fi
}

for f in "$DIR"/migrations/*.sql; do apply "$f"; done

if [ "${SEED_DEMO_DATA:-false}" = "true" ]; then
  for f in "$DIR"/migrations/seeds/*.sql; do apply "$f"; done
fi

echo "==> Base de datos lista"
