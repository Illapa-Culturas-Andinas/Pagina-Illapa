#!/bin/sh
# Crea el .env de un servidor a partir de .env.example: secretos al azar y las direcciones públicas de
# sus dominios. No toca un .env que ya exista. En la carpeta de la plataforma:
#   sh infrastructure/release/init-env.sh <web-en> <web-es> <web-pt> <cms> <api> <correo para los certificados> [imágenes]
# Sin el dominio de las imágenes, estas se guardan en el CMS.
# Deja la web sin indexar (SITE_INDEXABLE=false) hasta que se decida abrirla a los buscadores.
set -eu
[ $# -eq 6 ] || [ $# -eq 7 ] || { echo "uso: init-env.sh <web-en> <web-es> <web-pt> <cms> <api> <correo> [imágenes]" >&2; exit 1; }
cd "$(dirname "$0")/../.."
[ ! -e .env ] || { echo "ya existe un .env: no se toca" >&2; exit 1; }
[ -f .env.example ] || { echo "falta .env.example" >&2; exit 1; }
for domain in "$1" "$2" "$3" "$4" "$5" "${7:-$5}"; do
  echo "$domain" | grep -Eq '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' || { echo "dominio no válido: $domain" >&2; exit 1; }
done
echo "$6" | grep -Eq '^[^@ ]+@[^@ ]+$' || { echo "correo no válido: $6" >&2; exit 1; }
secret() { od -An -N32 -tx1 /dev/urandom | tr -d ' \n'; }
set_value() { # variable, valor
  if grep -q "^$1=" "$tmp"; then sed -i "s|^$1=.*|$1=$2|" "$tmp"; else echo "$1=$2" >> "$tmp"; fi
}
umask 077
tmp="$(mktemp .env.XXXXXX)"
trap 'rm -f "$tmp"' EXIT
cat .env.example > "$tmp"
for name in POSTGRES_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD DB_READONLY_PASSWORD DB_API_PASSWORD PAYLOAD_SECRET \
  INQUIRY_HASH_SECRET PLATFORM_TOKEN_SECRET REVALIDATE_SECRET CMS_READER_SECRET METRICS_TOKEN; do
  set_value "$name" "$(secret)"
done
set_value WEB_URL_EN "https://$1"
set_value WEB_URL_ES "https://$2"
set_value WEB_URL_PT "https://$3"
set_value CMS_PUBLIC_URL "https://$4"
set_value API_PUBLIC_URL "https://$5"
set_value DOMAIN_EN "$1"
set_value DOMAIN_ES "$2"
set_value DOMAIN_PT "$3"
set_value DOMAIN_CMS "$4"
set_value DOMAIN_API "$5"
set_value ACME_EMAIL "$6"
if [ -n "${7:-}" ]; then
  set_value IMAGES_PUBLIC_URL "https://$7"
  set_value DOMAIN_IMAGES "$7"
fi
set_value SITE_INDEXABLE false
# La entrada con TLS y Prometheus forman parte del servidor.
set_value COMPOSE_FILE compose.yaml:compose.edge.yaml
set_value COMPOSE_PROFILES observability
mv "$tmp" .env
trap - EXIT
echo ".env creado con secretos nuevos. Guarde una copia fuera del servidor: sin PAYLOAD_SECRET las sesiones y las claves guardadas dejan de valer."
