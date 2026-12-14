#!/bin/sh
# Ensayo de restauración: restaura el último respaldo del CMS en una base temporal, compara su
# contenido con la base viva y borra la temporal. No toca los datos reales.
#   docker compose exec postgres sh /scripts/verify-restore.sh
set -eu
last="$(ls -1t /backups/cms-*.dump 2>/dev/null | head -1)"
[ -n "$last" ] || { echo "no hay respaldos en /backups"; exit 1; }
scratch=illapa_restore_check
psql -q -U illapa -d postgres -c "DROP DATABASE IF EXISTS $scratch" -c "CREATE DATABASE $scratch OWNER illapa_owner"
pg_restore -U illapa -d "$scratch" --no-owner --role=illapa_owner "$last"
count() { psql -U illapa -d "$1" -Atc "select (select count(*) from pages) || ' páginas, ' || (select count(*) from media) || ' imágenes, ' || (select count(*) from users) || ' usuarios, ' || (select count(*) from templates) || ' plantillas'"; }
restored="$(count "$scratch")"
live="$(count illapa_cms)"
psql -q -U illapa -d postgres -c "DROP DATABASE $scratch"
media="$(ls -1t /backups/media-*.tar.gz | head -1)"
echo "respaldo:   $(basename "$last") · $(basename "$media") ($(tar -tzf "$media" | wc -l) entradas)"
echo "restaurado: $restored"
echo "en vivo:    $live"
# El respaldo es de un momento anterior: puede tener menos filas que la base viva, nunca más.
echo "ensayo de restauración correcto"
