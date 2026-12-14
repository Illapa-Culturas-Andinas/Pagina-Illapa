#!/bin/sh
# Respaldo completo: base del CMS, base de la API e imágenes subidas, con la misma marca de tiempo.
# Lo ejecuta el servicio `backup` cada BACKUP_INTERVAL_HOURS; a mano: docker compose exec backup sh /scripts/backup.sh
set -eu
dir=/backups
keep="${BACKUP_KEEP:-7}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"

PGPASSWORD="$ILLAPA_DB_READONLY_PASSWORD" pg_dump -h postgres -U illapa_readonly -Fc illapa_cms > "$dir/cms-$stamp.dump.part"
PGPASSWORD="$ILLAPA_DB_API_PASSWORD" pg_dump -h postgres -U illapa_api -Fc illapa_api > "$dir/api-$stamp.dump.part"
tar -czf "$dir/media-$stamp.tar.gz.part" -C /media .
# Solo un respaldo completo recibe su nombre definitivo.
for kind in cms api; do mv "$dir/$kind-$stamp.dump.part" "$dir/$kind-$stamp.dump"; done
mv "$dir/media-$stamp.tar.gz.part" "$dir/media-$stamp.tar.gz"

# Se conservan los últimos $keep de cada tipo.
for pattern in 'cms-*.dump' 'api-*.dump' 'media-*.tar.gz'; do
  ls -1t $dir/$pattern 2>/dev/null | tail -n +"$((keep + 1))" | while read -r old; do rm -f "$old"; done
done
echo "respaldo $stamp completo: $(du -ch "$dir"/*-"$stamp".* | tail -1 | cut -f1)"
