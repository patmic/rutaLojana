#!/bin/sh
# Comprueba el aislamiento con la contraseña y el rol reales de cada servicio.
# Todo ocurre en transacciones con ROLLBACK, así que no deja datos.
# Necesita los datos semilla.
set -eu

as() { # as <rol> <contraseña> <archivo>
  echo "==> $1"
  PGUSER=$1 PGPASSWORD=$2 psql -X -q -v ON_ERROR_STOP=1 -f "/database/tests/$3" -o /dev/null
}

psql -X -q -v ON_ERROR_STOP=1 -f /database/tests/structure.sql -o /dev/null
as svc_catalog       "$DB_PASSWORD_CATALOG"       catalog.sql
as svc_promos        "$DB_PASSWORD_PROMOS"        promos.sql
as svc_reservations  "$DB_PASSWORD_RESERVATIONS"  reservations.sql
as svc_orders        "$DB_PASSWORD_ORDERS"        orders.sql
as svc_loyalty       "$DB_PASSWORD_LOYALTY"       loyalty.sql
as svc_media         "$DB_PASSWORD_MEDIA"         media.sql
as svc_tenant_auth   "$DB_PASSWORD_TENANT_AUTH"   tenancy.sql
as svc_observability "$DB_PASSWORD_OBSERVABILITY" observability.sql
echo "OK: aislamiento entre negocios verificado"
