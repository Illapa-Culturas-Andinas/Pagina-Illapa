#!/bin/sh
# Restauración REAL desde el almacén externo: sustituye las dos bases y las imágenes por las del último
# respaldo completo. Borra lo que haya. Para ensayar sin tocar nada, use restore-drill.sh.
#
# Antes, detenga lo que escribe:  docker compose stop cms api web-en web-es web-pt
# Después, arranque de nuevo:     docker compose up -d
#   docker compose run --rm -v platform_media:/restore-media -e RESTORE_CONFIRM=yes \
#     -e AGE_IDENTITY="$(cat clave-privada.txt)" -e POSTGRES_PASSWORD backup sh /scripts/restore.sh
set -eu
[ "${RESTORE_CONFIRM:-}" = yes ] || { echo "esto sustituye los datos actuales; repita con RESTORE_CONFIRM=yes" >&2; exit 1; }
: "${POSTGRES_PASSWORD:?Pase POSTGRES_PASSWORD}"
[ -d /restore-media ] || { echo "monte el volumen de imágenes en /restore-media" >&2; exit 1; }
. /scripts/remote.sh
started="$(date +%s)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
fetch_latest "$work"

export PGPASSWORD="$POSTGRES_PASSWORD"
busy="$(psql -h postgres -U postgres -d postgres -Atqc "select count(*) from pg_stat_activity where datname in ('cms','inquiry_api') and pid <> pg_backend_pid()")"
[ "$busy" = 0 ] || { echo "hay $busy conexiones abiertas a las bases: detenga antes el CMS, la API y las webs" >&2; exit 1; }
# Cada base en una sola transacción: o queda la del respaldo entera, o queda como estaba.
pg_restore -h postgres -U postgres -d cms --clean --if-exists --single-transaction --no-owner --role=cms_owner "$work/cms-$last.dump"
pg_restore -h postgres -U postgres -d inquiry_api --clean --if-exists --single-transaction --no-owner --role=inquiry_api "$work/api-$last.dump"
find /restore-media -mindepth 1 -delete
tar -xzf "$work/media-$last.tar.gz" -C /restore-media
echo "restaurado el respaldo $last en $(( $(date +%s) - started )) segundos: $(find /restore-media -type f | wc -l) imágenes"
echo "arranque ahora los servicios: docker compose up -d"
