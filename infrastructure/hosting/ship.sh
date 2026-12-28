#!/bin/sh
# Lleva las webs de una versión publicada a un alojamiento con Node.js y SSH (cPanel), una carpeta por
# mercado. Lo que se instala sale de la imagen `web` firmada, la misma que usaría un servidor con Docker.
# Lo ejecuta .github/workflows/release.yml cuando el CMS y la API de esa versión ya están desplegados.
#   RELEASE_VERSION, RELEASE_REGISTRY     versión y registro (ghcr.io/organizacion/repositorio)
#   HOSTING_SITES                         mercado=dirección, separados por espacios
#                                         (illapa-en=https://en.ejemplo.com illapa-es=https://es.ejemplo.com)
#   HOSTING_INDEXABLE                     mercados abiertos a los buscadores; vacío, todos ocultos
#   HOSTING_CMS_URL, HOSTING_API_URL      direcciones públicas del CMS y de la API
#   CMS_READER_SECRET, REVALIDATE_SECRET  los mismos que en el .env del servidor
#   HOSTING_ENV                           opcional: otras variables de la web, una por línea
#   HOSTING_SSH_HOST, HOSTING_SSH_USER, HOSTING_SSH_KEY, HOSTING_SSH_KNOWN_HOSTS, HOSTING_SSH_PORT
#   HOSTING_PATH                          carpeta de las webs en el alojamiento, fuera de public_html
set -eu
: "${RELEASE_VERSION:?}" "${RELEASE_REGISTRY:?}" "${HOSTING_SITES:?}" "${HOSTING_CMS_URL:?}" "${HOSTING_API_URL:?}"
: "${CMS_READER_SECRET:?}" "${REVALIDATE_SECRET:?}" "${HOSTING_PATH:?}"
: "${HOSTING_SSH_HOST:?}" "${HOSTING_SSH_USER:?}" "${HOSTING_SSH_KEY:?}" "${HOSTING_SSH_KNOWN_HOSTS:?}"
echo "$RELEASE_VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$' || { echo "versión no válida: $RELEASE_VERSION" >&2; exit 1; }
# Van en una orden remota: solo se admiten rutas y direcciones sin caracteres especiales.
echo "$HOSTING_PATH" | grep -Eq '^/[A-Za-z0-9/_.-]+$' || { echo "carpeta no válida: $HOSTING_PATH" >&2; exit 1; }
for market in $HOSTING_SITES; do
  echo "$market" | grep -Eq '^[a-z][a-z0-9-]+=https?://[a-z0-9.:-]+$' || { echo "mercado no válido: $market" >&2; exit 1; }
done
cd "$(dirname "$0")/../.."
. infrastructure/release/tools.sh
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
umask 077
printf '%s\n' "$HOSTING_SSH_KEY" > "$work/key"
printf '%s\n' "$HOSTING_SSH_KNOWN_HOSTS" > "$work/known_hosts"
remote() {
  ssh -i "$work/key" -p "${HOSTING_SSH_PORT:-22}" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$work/known_hosts" "$HOSTING_SSH_USER@$HOSTING_SSH_HOST" "$@"
}

# La web compilada, sacada de su imagen después de comprobar la firma.
ref="$RELEASE_REGISTRY/web"
docker pull --quiet "$ref:$RELEASE_VERSION" > /dev/null
pinned="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$ref:$RELEASE_VERSION" | grep -F "$ref@" | head -1)"
[ -n "$pinned" ] || { echo "no se pudo leer el digest de $ref:$RELEASE_VERSION" >&2; exit 1; }
# shellcheck disable=SC2086
RELEASE_DOCKER_ARGS="${RELEASE_DOCKER_ARGS:-} -v $(realpath infrastructure/release/cosign.pub):/cosign.pub:ro" \
  tool "$COSIGN_IMAGE" verify --key /cosign.pub --insecure-ignore-tlog=true ${COSIGN_FLAGS:-} "$pinned" > /dev/null
mkdir -p "$work/send/env"
container="$(docker create "$pinned")"
docker cp --quiet "$container:/workspace" "$work/send/web"
docker rm "$container" > /dev/null

urls="$(for market in $HOSTING_SITES; do printf '%s,' "${market#*=}"; done)"
for market in $HOSTING_SITES; do
  site="${market%%=*}"
  indexable=false
  for open in ${HOSTING_INDEXABLE:-}; do [ "$open" != "$site" ] || indexable=true; done
  {
    # Si una variable se repite vale la última: lo propio del mercado va detrás.
    printf '%s\n' "${HOSTING_ENV:-}"
    cat << EOF
SITE_ID=$site
SITE_PUBLIC_URL=${market#*=}
SITE_INDEXABLE=$indexable
CMS_BASE_URL=$HOSTING_CMS_URL
CMS_PUBLIC_URL=$HOSTING_CMS_URL
API_PUBLIC_URL=$HOSTING_API_URL
CMS_READER_SECRET=$CMS_READER_SECRET
REVALIDATE_SECRET=$REVALIDATE_SECRET
WEB_URLS=${urls%,}
EOF
  } > "$work/send/env/$site"
done
cp infrastructure/hosting/app.cjs infrastructure/hosting/install.sh "$work/send/"

incoming="$HOSTING_PATH/.incoming"
tar -czf - -C "$work/send" . | remote "rm -rf '$incoming' && mkdir -p '$incoming' && tar -xzf - -C '$incoming'"
status=0
remote "sh '$incoming/install.sh' '$RELEASE_VERSION' '$HOSTING_PATH' $HOSTING_SITES" || status=1
remote "rm -rf '$incoming'" || true
exit $status
