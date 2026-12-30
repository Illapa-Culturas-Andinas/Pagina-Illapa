#!/bin/sh
# Publica una versión: construye las cinco imágenes con su inventario de componentes (SBOM) y su
# procedencia, las sube al registro, las escanea y firma las que pasan. Una imagen sin firma no pasó
# el escaneo o no salió de aquí: deploy.sh la rechaza. Lo ejecuta .github/workflows/release.yml.
#   RELEASE_REGISTRY   registro y carpeta, p. ej. ghcr.io/organizacion/repositorio
#   RELEASE_VERSION    versión sin la «v», p. ej. 1.4.0
#   COSIGN_PRIVATE_KEY, COSIGN_PASSWORD   clave privada de firma y su contraseña
set -eu
: "${RELEASE_REGISTRY:?Defina RELEASE_REGISTRY}" "${RELEASE_VERSION:?Defina RELEASE_VERSION}"
: "${COSIGN_PRIVATE_KEY:?Defina COSIGN_PRIVATE_KEY}" "${COSIGN_PASSWORD?Defina COSIGN_PASSWORD}"
cd "$(dirname "$0")/../.."
. infrastructure/release/tools.sh
. infrastructure/release/asistente.env
revision="$(git rev-parse HEAD)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

for target in $images; do
  ref="$RELEASE_REGISTRY/$target"
  # El asistente vive en su repositorio: se construye desde el commit fijado en asistente.env.
  case "$target" in
    assistant) set -- "$ASSISTANT_SOURCE" ;;
    *) set -- --target "$target" --label "org.opencontainers.image.revision=$revision" . ;;
  esac
  docker buildx build --tag "$ref:$RELEASE_VERSION" --push \
    --sbom=true --provenance=mode=max --metadata-file "$work/$target.json" \
    --label "org.opencontainers.image.version=$RELEASE_VERSION" "$@"
  digest="$(tr -d '\n' < "$work/$target.json" | sed -n 's/.*"containerimage.digest": *"\(sha256:[0-9a-f]*\)".*/\1/p')"
  [ -n "$digest" ] || { echo "no se pudo leer el digest de $target" >&2; exit 1; }
  echo "$ref@$digest" >> "$work/published"
done

# Escaneo de lo que se subió, no de una copia local: las mismas reglas que el CI.
while read -r pinned; do
  # Baja la imagen del registro antes de analizarla: la del CMS supera el límite de 5 minutos de Trivy.
  tool "$TRIVY_IMAGE" image --timeout 20m --scanners vuln --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 --quiet "$pinned"
done < "$work/published"

# Firma por digest: cubre la imagen, su SBOM y su procedencia. Sin registro público de transparencia:
# el repositorio es privado y ese registro publicaría su nombre.
while read -r pinned; do
  # shellcheck disable=SC2086
  RELEASE_DOCKER_ARGS="${RELEASE_DOCKER_ARGS:-} -e COSIGN_PRIVATE_KEY -e COSIGN_PASSWORD" \
    tool "$COSIGN_IMAGE" sign --yes --key env://COSIGN_PRIVATE_KEY $cosign_offline ${COSIGN_FLAGS:-} "$pinned"
  echo "publicada y firmada: $pinned"
done < "$work/published"
