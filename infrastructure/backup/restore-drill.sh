#!/bin/sh
# Simulacro de restauración desde el almacén externo: baja el último respaldo completo, lo descifra,
# restaura las dos bases en bases temporales, las compara con las vivas, cuenta las imágenes y lo
# borra todo. No toca los datos reales. Dice cuánto tardó: es la medida real del tiempo de recuperación.
#
# Necesita la clave privada de cifrado, que NO vive en el servidor: se pasa solo para el simulacro.
#   docker compose run --rm -e AGE_IDENTITY="$(cat clave-privada.txt)" -e POSTGRES_PASSWORD backup sh /scripts/restore-drill.sh
set -eu
: "${POSTGRES_PASSWORD:?Pase POSTGRES_PASSWORD}"
. /scripts/remote.sh
started="$(date +%s)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fetch_latest "$work"

export PGPASSWORD="$POSTGRES_PASSWORD"
sql() { psql -h postgres -U postgres -d "$1" -Atqc "$2"; }
restore() { # base temporal, propietario, volcado
  sql postgres "DROP DATABASE IF EXISTS $1" && sql postgres "CREATE DATABASE $1 OWNER $2"
  pg_restore -h postgres -U postgres -d "$1" --no-owner --role="$2" "$3"
}
cms_count="select (select count(*) from pages) || ' páginas, ' || (select count(*) from media) || ' imágenes, ' || (select count(*) from users) || ' usuarios'"
api_count="select (select count(*) from inquiry.requests) || ' consultas, ' || (select count(*) from claim.records) || ' hojas de reclamación'"
restore drill_cms cms_owner "$work/cms-$last.dump"
restore drill_api inquiry_api "$work/api-$last.dump"
cms_restored="$(sql drill_cms "$cms_count")"; api_restored="$(sql drill_api "$api_count")"
sql postgres "DROP DATABASE drill_cms" && sql postgres "DROP DATABASE drill_api"
mkdir "$work/media" && tar -xzf "$work/media-$last.tar.gz" -C "$work/media"
[ ! -f "$work/images-$last.tar" ] || tar -xf "$work/images-$last.tar" -C "$work/media"
files="$(find "$work/media" -type f | wc -l)"

echo "respaldo externo: $last ($(du -sh "$work" | cut -f1) descifrado)"
echo "CMS restaurado:   $cms_restored"
echo "CMS en vivo:      $(sql cms "$cms_count")"
echo "API restaurada:   $api_restored"
echo "API en vivo:      $(sql inquiry_api "$api_count")"
echo "imágenes:         $files archivos en el respaldo, $(find /media /images -type f | wc -l) en vivo"
# El respaldo es de un momento anterior: puede tener menos filas que la base viva, nunca más.
echo "simulacro correcto en $(( $(date +%s) - started )) segundos"
