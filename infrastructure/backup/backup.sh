#!/bin/sh
# Respaldo completo: base del CMS, base de la API e imágenes subidas, con la misma marca de tiempo.
# Con un almacén externo configurado (BACKUP_S3_*), cada archivo se cifra aquí y se sube cifrado.
# Lo ejecuta el servicio `backup` cada BACKUP_INTERVAL_HOURS; a mano: docker compose exec backup sh /scripts/backup.sh
set -eu
dir=/backups
keep="${BACKUP_KEEP:-7}"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"

# Antes de trabajar: si hay almacén externo, tiene que haber con qué cifrar. Nada sale sin cifrar.
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  case "${BACKUP_AGE_RECIPIENT:-}" in
    age1*) ;;
    *) echo "respaldo externo configurado sin clave pública de cifrado (BACKUP_AGE_RECIPIENT): no se hace nada" >&2; exit 1 ;;
  esac
fi

PGPASSWORD="$DB_READONLY_PASSWORD" pg_dump -h postgres -U cms_readonly -Fc cms > "$dir/cms-$stamp.dump.part"
PGPASSWORD="$DB_API_PASSWORD" pg_dump -h postgres -U inquiry_api -Fc inquiry_api > "$dir/api-$stamp.dump.part"
tar -czf "$dir/media-$stamp.tar.gz.part" -C /media .
# Sin comprimir: ya son imágenes comprimidas. Un contenedor creado antes que el servicio de imágenes no tiene
# su volumen (y aún no hay nada que respaldar): es el que hace el respaldo previo al desplegarlo por primera vez.
images=''
if [ -d /images ]; then
  images="$dir/images-$stamp.tar"
  tar -cf "$images.part" -C /images .
fi
# Solo un respaldo completo recibe su nombre definitivo.
for kind in cms api; do mv "$dir/$kind-$stamp.dump.part" "$dir/$kind-$stamp.dump"; done
mv "$dir/media-$stamp.tar.gz.part" "$dir/media-$stamp.tar.gz"
[ -z "$images" ] || mv "$images.part" "$images"

# Se conservan los últimos $keep de cada tipo. Del servicio de imágenes, solo dos: sus archivos no cambian nunca, así
# que la última copia sirve también para las bases anteriores (le faltan solo las imágenes borradas desde entonces).
prune() {
  ls -1t $dir/$1 2>/dev/null | tail -n +"$(($2 + 1))" | while read -r old; do rm -f "$old"; done
}
for pattern in 'cms-*.dump' 'api-*.dump' 'media-*.tar.gz'; do prune "$pattern" "$keep"; done
prune 'images-*.tar' "$((keep < 2 ? keep : 2))"
echo "respaldo $stamp completo: $(du -ch "$dir"/*-"$stamp".* | tail -1 | cut -f1)"

# Copia fuera del servidor. Se cifra con la clave pública: el servidor no puede descifrar lo que sube,
# así que quien entre en él no lee los respaldos anteriores. La clave privada se guarda en otro sitio.
if [ -n "${BACKUP_S3_BUCKET:-}" ]; then
  . /scripts/remote.sh
  outbox="$dir/.outbox"
  rm -rf "$outbox" && mkdir -p "$outbox"
  for file in "$dir/cms-$stamp.dump" "$dir/api-$stamp.dump" "$dir/media-$stamp.tar.gz" ${images:+"$images"}; do
    age -r "$BACKUP_AGE_RECIPIENT" -o "$outbox/$(basename "$file").age" "$file"
  done
  # Borrado de los antiguos, si la clave de acceso lo permite. Con una clave sin permiso de borrado
  # (recomendado), deje BACKUP_REMOTE_KEEP_DAYS vacío y use las reglas de ciclo de vida del almacén.
  if [ -n "${BACKUP_REMOTE_KEEP_DAYS:-}" ]; then
    rclone delete "$remote" --min-age "${BACKUP_REMOTE_KEEP_DAYS}d" --rmdirs --quiet
  fi
  # rclone comprueba tamaño y suma de cada archivo subido; si uno falla, el respaldo falla.
  rclone copy "$outbox" "$remote/$stamp" --quiet
  # La marca se sube al final: un respaldo externo sin ella está a medias y el simulacro lo ignora.
  echo "$stamp" | rclone rcat "$remote/$stamp/complete" --quiet
  rm -rf "$outbox"
  echo "respaldo $stamp cifrado y copiado a $BACKUP_S3_BUCKET"
fi
# Para la comprobación de salud del contenedor: cuándo terminó bien el último.
date +%s > "$dir/.last-success"
