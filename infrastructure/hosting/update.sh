#!/bin/sh
# Mantiene al día las webs en un alojamiento con Node.js que no admite conexiones de fuera (cPanel
# compartido). Lo lanza el cron del alojamiento: pregunta al CMS qué versión está desplegada y, si es
# otra, la baja, comprueba su suma y la instala con install.sh. Solo escribe si hace algo o si falla, y
# el cron lo envía por correo. Una versión que falla no se reintenta hasta que haya otra o se borre `.failed`.
#   sh update.sh [carpeta de las webs]      (por defecto, la de este archivo)
# Configuración, en `webs.env` de esa carpeta (permisos 600):
#   HOSTING_SITES      "mercado=dirección mercado=dirección"
#   HOSTING_INDEXABLE  mercados abiertos a los buscadores, separados por espacios; vacío, todos ocultos
#   HOSTING_CMS_URL, HOSTING_API_URL      direcciones públicas del CMS y de la API
#   HOSTING_IMAGE_SOURCES  otros orígenes de imágenes, separados por comas: los mismos que IMAGE_SOURCES en el servidor.
#                      El del servicio de imágenes lo dice el CMS
#   HOSTING_TURNSTILE_SITE_KEY, HOSTING_INDEXNOW_KEY  si el servidor las usa, las mismas (son públicas)
#   CMS_READER_SECRET, REVALIDATE_SECRET  los mismos que en el .env del servidor. No hacen falta si existe
#                      `webs.key`: el servidor los entrega cifrados para esa clave (docs/OPERACION.md)
set -eu
umask 077
root="$(cd "${1:-$(dirname "$0")}" && pwd)"
[ -f "$root/webs.env" ] || { echo "falta $root/webs.env" >&2; exit 1; }
. "$root/webs.env"
: "${HOSTING_SITES:?}" "${HOSTING_CMS_URL:?}" "${HOSTING_API_URL:?}"
for market in $HOSTING_SITES; do
  echo "$market" | grep -Eq '^[a-z][a-z0-9-]+=https?://[a-z0-9.:-]+$' || { echo "mercado no válido: $market" >&2; exit 1; }
done
# Una sola ejecución a la vez: la siguiente del cron no espera, se retira.
exec 9> "$root/.lock"
flock -n 9 || exit 0

# El secreto va por la entrada, no en la orden: no se ve en la lista de procesos.
fetch() { # ruta, archivo, segundos
  printf 'X-Platform-Reader: %s\n' "$CMS_READER_SECRET" \
    | curl -fsS --retry 2 --max-time "$3" -H @- -o "$2" "$HOSTING_CMS_URL/api/webs/$1"
}
work="$root/.incoming"
rm -rf "$work" && mkdir -p "$work"
trap 'rm -rf "$work"' EXIT
if [ -f "$root/webs.key" ]; then
  # Sin respuesta (el CMS se está reiniciando) no hay nada que hacer: ya se verá en la próxima.
  curl -fsS --retry 2 --max-time 20 -o "$work/access" "$HOSTING_CMS_URL/api/webs/access" 2> "$work/error" \
    || { [ -t 1 ] && cat "$work/error" >&2; exit 0; }
  base64 -d "$work/access" > "$work/access.bin"
  access="$(openssl pkeyutl -decrypt -inkey "$root/webs.key" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 \
    -in "$work/access.bin")" || { echo "webs.key no abre los secretos del servidor" >&2; exit 1; }
  CMS_READER_SECRET="$(echo "$access" | sed -n 's/^CMS_READER_SECRET=//p')"
  REVALIDATE_SECRET="$(echo "$access" | sed -n 's/^REVALIDATE_SECRET=//p')"
fi
: "${CMS_READER_SECRET:?}" "${REVALIDATE_SECRET:?}"
# Con el CMS reiniciándose no hay respuesta: ya se verá en la próxima.
fetch release "$work/release.json" 20 2> "$work/error" || { [ -t 1 ] && cat "$work/error" >&2; exit 0; }
version="$(sed -n 's/.*"version":"\([^"]*\)".*/\1/p' "$work/release.json")"
sum="$(sed -n 's/.*"sha256":"\([0-9a-f]*\)".*/\1/p' "$work/release.json")"
images="$(sed -n 's/.*"images":"\(https:[^",]*\)".*/\1/p' "$work/release.json")"
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$' || { echo "versión no válida: $version" >&2; exit 1; }

# Un cambio en webs.env, en los secretos o en este guion también se aplica, sin esperar a otra versión.
settings="$({ cat "$root/webs.env" "$0"; echo "$CMS_READER_SECRET $REVALIDATE_SECRET $images"; } | sha256sum | cut -d' ' -f1)"
wanted="$version $settings"
[ "$wanted" != "$(cat "$root/.installed" 2> /dev/null || true)" ] || exit 0
[ "$wanted" != "$(cat "$root/.failed" 2> /dev/null || true)" ] || exit 0

fetch package "$work/package.tar.gz" 300
echo "$sum  $work/package.tar.gz" | sha256sum -c --status || { echo "el paquete de $version no coincide con su suma" >&2; exit 1; }
tar -xzf "$work/package.tar.gz" -C "$work"
rm "$work/package.tar.gz"

mkdir -p "$work/env"
urls="$(for market in $HOSTING_SITES; do printf '%s,' "${market#*=}"; done)"
for market in $HOSTING_SITES; do
  site="${market%%=*}"
  indexable=false
  for open in ${HOSTING_INDEXABLE:-}; do [ "$open" != "$site" ] || indexable=true; done
  cat > "$work/env/$site" << EOF
SITE_ID=$site
SITE_PUBLIC_URL=${market#*=}
SITE_INDEXABLE=$indexable
CMS_BASE_URL=$HOSTING_CMS_URL
CMS_PUBLIC_URL=$HOSTING_CMS_URL
API_PUBLIC_URL=$HOSTING_API_URL
IMAGE_SOURCES=${HOSTING_IMAGE_SOURCES:-},$images
TURNSTILE_SITE_KEY=${HOSTING_TURNSTILE_SITE_KEY:-}
INDEXNOW_KEY=${HOSTING_INDEXNOW_KEY:-}
CMS_READER_SECRET=$CMS_READER_SECRET
REVALIDATE_SECRET=$REVALIDATE_SECRET
WEB_URLS=${urls%,}
EOF
done
# shellcheck disable=SC2086
if sh "$work/install.sh" "$version" "$root" $HOSTING_SITES; then
  echo "$wanted" > "$root/.installed"
  rm -f "$root/.failed"
  # Este guion también se renueva: se sustituye entero, sin tocar el que se está ejecutando.
  cp "$work/update.sh" "$root/update.sh.next" && mv -f "$root/update.sh.next" "$root/update.sh"
else
  echo "$wanted" > "$root/.failed"
  echo "la versión $version no se instaló: borre $root/.failed para reintentarla" >&2
  exit 1
fi
