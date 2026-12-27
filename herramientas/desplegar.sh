#!/bin/bash
# Pone Ruta Lojana en un servidor con Docker. Se corre en el servidor, dentro del
# repositorio, y se repite para actualizar:
#
#   bash herramientas/desplegar.sh           # ya hay un proxy con HTTPS (nginx, Caddy…)
#   bash herramientas/desplegar.sh --https   # no lo hay: Caddy usa los puertos 80 y 443
#
# La primera vez crea las claves en localidad-ecosystem/.env, solo legible por quien lo
# corre, y no las muestra. Para guardarlas en otra parte: RUTA_ENV=/ruta/al/archivo.
# Con el proxy propio, apúntalo a http://127.0.0.1:4100.
set -euo pipefail
cd "$(dirname "$0")/../localidad-ecosystem"

env_file="${RUTA_ENV:-.env}"
profiles=(--profile produccion)
[[ "${1:-}" == "--https" ]] && profiles+=(--profile https)
compose=(docker compose --env-file "$env_file" -f docker-compose.yml -f docker-compose.produccion.yml "${profiles[@]}")

docker info >/dev/null 2>&1 || { echo "Docker no responde. Revisa que esté encendido y que tengas permiso."; exit 1; }

secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
ask() { # ask VARIABLE "pregunta" [valor por defecto]
  local value="${!1:-}"
  if [[ -z "$value" ]]; then
    read -rp "$2${3:+ [$3]}: " value
    value="${value:-${3:-}}"
  fi
  [[ -n "$value" ]] || { echo "Hace falta: $2"; exit 1; }
  printf -v "$1" '%s' "$value"
}
ask_password() {
  [[ -n "${SUPERADMIN_PASSWORD:-}" ]] && return
  local again
  read -rsp "Contraseña del superAdmin (mínimo 12 caracteres): " SUPERADMIN_PASSWORD; echo
  read -rsp "Repítela: " again; echo
  [[ "$SUPERADMIN_PASSWORD" == "$again" ]] || { echo "No coinciden."; exit 1; }
}
# Docker Compose reemplaza "$": entre comillas simples el valor queda tal cual.
quote() { [[ "$1" != *"'"* ]] || { echo "No uses comillas simples en las respuestas." >&2; exit 1; }; printf "'%s'" "$1"; }

if [[ ! -f "$env_file" ]]; then
  echo "Primera vez en este servidor. Unas preguntas y listo."
  ask APP_HOST "Dominio de la app, sin https"
  ask SUPERADMIN_EMAIL "Correo del superAdmin"
  ask_password
  (( ${#SUPERADMIN_PASSWORD} >= 12 )) || { echo "La contraseña necesita al menos 12 caracteres."; exit 1; }
  echo "Los clientes entran con un código que llega a su correo. ¿Quién lo envía?"
  echo "Con Gmail hace falta una contraseña de aplicación, no la de siempre."
  ask SMTP_ADDR "Servidor de correo y puerto" "smtp.gmail.com:587"
  ask SMTP_USER "Usuario del correo"
  [[ -n "${SMTP_PASSWORD:-}" ]] || { read -rsp "Contraseña del correo: " SMTP_PASSWORD; echo; }
  umask 077
  {
    echo "# Creado por herramientas/desplegar.sh el $(date +%F). No lo subas a git."
    echo "APP_HOST=$(quote "$APP_HOST")"
    echo "APP_URL=$(quote "https://$APP_HOST")"
    echo "PUBLIC_API_URL=$(quote "https://$APP_HOST")"
    echo "ACME_EMAIL=$(quote "$SUPERADMIN_EMAIL")"
    echo "SUPERADMIN_EMAIL=$(quote "$SUPERADMIN_EMAIL")"
    echo "SUPERADMIN_PASSWORD=$(quote "$SUPERADMIN_PASSWORD")"
    echo "SMTP_ADDR=$(quote "$SMTP_ADDR")"
    echo "SMTP_USER=$(quote "$SMTP_USER")"
    echo "SMTP_PASSWORD=$(quote "$SMTP_PASSWORD")"
    echo "SMTP_FROM=$(quote "Ruta Lojana <$SMTP_USER>")"
    echo "SEED_DEMO_DATA=false"
    echo "JWT_SECRET=$(secret)"
    echo "POSTGRES_PASSWORD=$(secret)"
    echo "GRAFANA_ADMIN_PASSWORD=$(secret)"
    for s in TENANT_AUTH CATALOG PROMOS RESERVATIONS ORDERS OBSERVABILITY LOYALTY MEDIA; do
      echo "DB_PASSWORD_$s=$(secret)"
    done
  } >"$env_file"
  echo "Claves guardadas en $(realpath "$env_file")"
fi

"${compose[@]}" config --quiet
# De a dos: compilar todo a la vez deja sin memoria a un servidor pequeño.
COMPOSE_PARALLEL_LIMIT=2 "${compose[@]}" build
"${compose[@]}" up -d --remove-orphans
# Compose no nota los cambios dentro de su configuración: se reinician los proxies.
front=(edge); [[ "${1:-}" == "--https" ]] && front+=(caddy)
"${compose[@]}" up -d --force-recreate --no-deps "${front[@]}"

echo -n "Esperando a que todo responda"
saved() { sed -n "s/^$1=//p" "$env_file" | tr -d "'\""; }
port="${EDGE_PORT:-$(saved EDGE_PORT)}"
for _ in $(seq 60); do
  if curl -fsS -o /dev/null "http://127.0.0.1:${port:-4100}/api/public/sites"; then
    echo; echo "Listo: $(saved APP_URL)"
    echo "Panel: la misma dirección con /panel"
    exit 0
  fi
  echo -n .; sleep 3
done
echo; "${compose[@]}" ps
echo "Algo no arrancó. Mira la tabla de arriba y los registros del que no diga healthy."
exit 1
