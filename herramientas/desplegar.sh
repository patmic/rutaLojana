#!/bin/bash
# Pone Ruta Lojana en un servidor con Docker. Se corre en el servidor, dentro del
# repositorio, y se repite para actualizar:
#
#   bash herramientas/desplegar.sh           # ya hay un proxy con HTTPS (nginx, Caddy…)
#   bash herramientas/desplegar.sh --https   # no lo hay: Caddy usa los puertos 80 y 443
#
# Para cambiar algo de una instalación que ya existe:
#
#   bash herramientas/desplegar.sh --cuentas                  # superAdmin y correo de la plataforma
#   bash herramientas/desplegar.sh --dominio app.ejemplo.com  # dirección de la app
#   bash herramientas/desplegar.sh --google ID                # botón "Continuar con Google"
#
# La primera vez crea las claves en webCore/.env, solo legible por quien lo
# corre, y no las muestra. Para guardarlas en otra parte: RUTA_ENV=/ruta/al/archivo.
# Con el proxy propio, apúntalo a http://127.0.0.1:4100. Si ese proxy es un contenedor,
# PROXY_NETWORK=su-red la primera vez, y apúntalo a http://ruta-lojana:80.
set -euo pipefail
umask 077
cd "$(dirname "$0")/../webCore"
# La carpeta se llamaba localidad-ecosystem: el .env, que Git no mueve, se trae a la nueva.
if [[ -f ../localidad-ecosystem/.env && ! -e .env ]]; then mv ../localidad-ecosystem/.env .env; fi

env_file="${RUTA_ENV:-.env}"
https='' change_accounts='' new_host='' google=''
while (( $# )); do
  case "$1" in
    --https) https=1 ;;
    --cuentas) change_accounts=1 ;;
    --dominio) new_host="${2:?Escribe el dominio nuevo, sin https}"; shift ;;
    --google) google="${2:?Escribe el ID de cliente de Google}"; shift
      [[ "$google" == *.apps.googleusercontent.com ]] || { echo "El ID de cliente termina en .apps.googleusercontent.com"; exit 1; } ;;
    *) echo "No conozco la opción $1"; exit 1 ;;
  esac
  shift
done

docker info >/dev/null 2>&1 || { echo "Docker no responde. Revisa que esté encendido y que tengas permiso."; exit 1; }

# Sin nombre de proyecto, Compose usaba el de la carpeta antigua: se fija para seguir con esos datos.
if [[ -f "$env_file" ]] && ! grep -q '^COMPOSE_PROJECT_NAME=' "$env_file" && docker volume inspect localidad-ecosystem_postgres-data >/dev/null 2>&1; then
  printf '\nCOMPOSE_PROJECT_NAME=localidad-ecosystem\n' >>"$env_file"
fi

secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
# Docker Compose reemplaza "$": entre comillas simples el valor queda tal cual.
quote() { [[ "$1" != *"'"* ]] || { echo "No uses comillas simples en las respuestas." >&2; exit 1; }; printf "'%s'" "$1"; }
saved() { sed -n "s/^$1=//p" "$env_file" | tr -d "'\""; }
save() { # save VARIABLE valor: agrega la línea o reemplaza la que había
  local value
  value="$(quote "$2")"
  { grep -v "^$1=" "$env_file" || true; echo "$1=$value"; } >"$env_file.nuevo"
  mv "$env_file.nuevo" "$env_file"
}
ask() { # ask VARIABLE "pregunta" [valor por defecto]
  local value="${!1:-}"
  if [[ -z "$value" ]]; then
    read -rp "$2${3:+ [$3]}: " value
    value="${value:-${3:-}}"
  fi
  [[ -n "$value" ]] || { echo "Hace falta: $2"; exit 1; }
  printf -v "$1" '%s' "$value"
}
ask_accounts() {
  ask SUPERADMIN_EMAIL "Correo del superAdmin"
  if [[ -z "${SUPERADMIN_PASSWORD:-}" ]]; then
    local again
    read -rsp "Contraseña del superAdmin (mínimo 12 caracteres): " SUPERADMIN_PASSWORD; echo
    read -rsp "Repítela: " again; echo
    [[ "$SUPERADMIN_PASSWORD" == "$again" ]] || { echo "No coinciden."; exit 1; }
  fi
  (( ${#SUPERADMIN_PASSWORD} >= 12 )) || { echo "La contraseña necesita al menos 12 caracteres."; exit 1; }
  echo "Los clientes aceptan su cuenta desde un correo. ¿Quién lo envía?"
  echo "Con Gmail hace falta una contraseña de aplicación, no la de siempre."
  ask SMTP_ADDR "Servidor de correo y puerto" "smtp.gmail.com:587"
  ask SMTP_USER "Usuario del correo"
  [[ -n "${SMTP_PASSWORD:-}" ]] || { read -rsp "Contraseña del correo: " SMTP_PASSWORD; echo; }
}
save_accounts() {
  save SUPERADMIN_EMAIL "$SUPERADMIN_EMAIL"
  save SUPERADMIN_PASSWORD "$SUPERADMIN_PASSWORD"
  save ACME_EMAIL "$SUPERADMIN_EMAIL"
  save SMTP_ADDR "$SMTP_ADDR"
  save SMTP_USER "$SMTP_USER"
  save SMTP_PASSWORD "$SMTP_PASSWORD"
  save SMTP_FROM "Ruta Lojana <$SMTP_USER>"
}
save_host() {
  save APP_HOST "$1"
  save APP_URL "https://$1"
  save PUBLIC_API_URL "https://$1"
}

old_admin=''
if [[ ! -f "$env_file" ]]; then
  echo "Primera vez en este servidor. Unas preguntas y listo."
  ask APP_HOST "Dominio de la app, sin https"
  ask_accounts
  {
    echo "# Creado por herramientas/desplegar.sh el $(date +%F). No lo subas a git."
    echo "SEED_DEMO_DATA=false"
    echo "JWT_SECRET=$(secret)"
    echo "POSTGRES_PASSWORD=$(secret)"
    echo "GRAFANA_ADMIN_PASSWORD=$(secret)"
    for s in TENANT_AUTH CATALOG PROMOS RESERVATIONS ORDERS OBSERVABILITY LOYALTY MEDIA; do
      echo "DB_PASSWORD_$s=$(secret)"
    done
  } >"$env_file"
  save_host "$APP_HOST"
  save_accounts
  [[ -z "${PROXY_NETWORK:-}" ]] || save PROXY_NETWORK "$PROXY_NETWORK"
  [[ -z "${EDGE_PORT:-}" ]] || save EDGE_PORT "$EDGE_PORT"
  echo "Claves guardadas en $(realpath "$env_file")"
else
  [[ -z "$new_host" ]] || save_host "$new_host"
  if [[ -n "$change_accounts" ]]; then
    old_admin="$(saved SUPERADMIN_EMAIL)"
    ask_accounts
  fi
fi
[[ -z "$google" ]] || save GOOGLE_CLIENT_ID "$google"

files=(-f docker-compose.yml -f docker-compose.produccion.yml)
network="$(saved PROXY_NETWORK)"
[[ -z "$network" ]] || files+=(-f docker-compose.proxy.yml)
profiles=(--profile produccion)
[[ -z "$https" ]] || profiles+=(--profile https)
compose=(docker compose --env-file "$env_file" "${files[@]}" "${profiles[@]}")

# La cuenta del superAdmin se crea al arrancar, si no existe. Para cambiarla se borra
# la anterior; los negocios y sus cuentas no se tocan.
if [[ -n "$old_admin" ]]; then
  "${compose[@]}" up -d --wait postgres
  "${compose[@]}" exec -T postgres sh -c \
    'exec psql -q -v ON_ERROR_STOP=1 -v correo="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"' _ "$old_admin" \
    <<<"DELETE FROM tenancy.users WHERE role = 'superadmin' AND lower(email) = lower(:'correo');"
  save_accounts
fi

"${compose[@]}" config --quiet
# De a dos: compilar todo a la vez deja sin memoria a un servidor pequeño. Compose no
# respeta COMPOSE_PARALLEL_LIMIT al compilar con Bake, por eso va en tandas.
"${compose[@]}" config --services | xargs -n 2 "${compose[@]}" build
"${compose[@]}" up -d --remove-orphans
# Compose no nota los cambios dentro de su configuración: se reinician los proxies.
restart=(edge)
[[ -z "$https" ]] || restart+=(caddy)
[[ -z "$old_admin" ]] || restart+=(tenant-auth-service)
"${compose[@]}" up -d --force-recreate --no-deps "${restart[@]}"

echo -n "Esperando a que todo responda"
port="${EDGE_PORT:-$(saved EDGE_PORT)}"
for _ in $(seq 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${port:-4100}/api/public/sites" 2>/dev/null; then
    echo; echo "Listo: $(saved APP_URL)"
    echo "Panel: la misma dirección con /admin"
    exit 0
  fi
  echo -n .; sleep 3
done
echo; "${compose[@]}" ps
echo "Algo no arrancó. Mira la tabla de arriba y los registros del que no diga healthy."
exit 1
