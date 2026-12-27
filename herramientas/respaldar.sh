#!/bin/bash
# Copia de la base de datos y de las fotos, en una carpeta por día. Conserva 14 días.
# Para que corra solo cada madrugada, en el servidor: crontab -e
#
#   15 3 * * * bash /ruta/al/repositorio/herramientas/respaldar.sh /respaldos/rutalojana
#
# Restaurar: docs/DESPLIEGUE.md
set -euo pipefail
target="${1:?Dime en qué carpeta guardar los respaldos}"
mkdir -p "$target"
target="$(cd "$target" && pwd)"
cd "$(dirname "$0")/../localidad-ecosystem"
compose=(docker compose --env-file "${RUTA_ENV:-.env}" -f docker-compose.yml -f docker-compose.produccion.yml --profile produccion)

umask 077
day="$target/$(date +%F)"
mkdir -p "$day"
"${compose[@]}" exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' >"$day/base.dump.tmp"
mv "$day/base.dump.tmp" "$day/base.dump"
"${compose[@]}" exec -T media-service sh -c 'tar -C /data -cf - .' | gzip >"$day/archivos.tar.gz.tmp"
mv "$day/archivos.tar.gz.tmp" "$day/archivos.tar.gz"
# Solo carpetas con nombre de fecha: nunca toca otra cosa que haya en el destino.
find "$target" -mindepth 1 -maxdepth 1 -type d -name '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' -mtime +14 -exec rm -r {} +
echo "Respaldo guardado en $day ($(du -sh "$day" | cut -f1))"
