#!/bin/sh
# Lleva una versión publicada a un servidor por SSH y la despliega allí. El servidor no tiene el
# repositorio ni credenciales propias: recibe los archivos que necesita para arrancar esa versión y un
# permiso para bajar las imágenes, que se retira al terminar. Lo ejecuta .github/workflows/release.yml
# desde el commit de esa versión.
#   RELEASE_VERSION, RELEASE_REGISTRY                versión y registro (ghcr.io/organizacion/repositorio)
#   SSH_HOST, SSH_USER, SSH_PATH                     servidor, usuario y carpeta de la plataforma (varias,
#                                                    separadas por espacios: una instancia en cada una)
#   SSH_KEY, SSH_KNOWN_HOSTS                         clave privada del usuario y huella del servidor
#   REGISTRY_USER, REGISTRY_TOKEN                    credencial de lectura del registro
#   SSH_PORT                                         puerto, si no es el 22
set -eu
: "${RELEASE_VERSION:?}" "${RELEASE_REGISTRY:?}" "${SSH_HOST:?}" "${SSH_USER:?}" "${SSH_PATH:?}" "${SSH_KEY:?}" "${SSH_KNOWN_HOSTS:?}"
: "${REGISTRY_USER:?}" "${REGISTRY_TOKEN:?}"
echo "$RELEASE_VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$' || { echo "versión no válida: $RELEASE_VERSION" >&2; exit 1; }
# La carpeta va entre comillas en órdenes remotas: solo se admiten rutas sin caracteres especiales.
for path in $SSH_PATH; do
  echo "$path" | grep -Eq '^/[A-Za-z0-9/_.-]+$' || { echo "carpeta no válida: $path" >&2; exit 1; }
done
cd "$(dirname "$0")/../.."
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
printf '%s\n' "$SSH_KEY" > "$dir/key" && chmod 600 "$dir/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$dir/known_hosts"
# El servidor se identifica con la huella guardada: nunca se acepta una desconocida.
remote() {
  ssh -i "$dir/key" -p "${SSH_PORT:-22}" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$dir/known_hosts" "$SSH_USER@$SSH_HOST" "$@"
}
host="${RELEASE_REGISTRY%%/*}"

printf '%s' "$REGISTRY_TOKEN" | remote "docker login '$host' -u '$REGISTRY_USER' --password-stdin > /dev/null 2>&1"
# Una instancia tras otra; si una falla (y vuelve a su versión anterior), las siguientes no se tocan.
status=0
for path in $SSH_PATH; do
  echo "== $path"
  # Se copian sobre lo que hay, sin sustituir carpetas: los contenedores en marcha las tienen montadas.
  if ! { git archive --format=tar HEAD compose.yaml compose.edge.yaml .env.example infrastructure \
    | remote "mkdir -p '$path/.incoming' && tar -x -C '$path/.incoming' && cd '$path' && cp -a .incoming/. . && rm -rf .incoming" \
    && remote "cd '$path' && RELEASE_REGISTRY='$RELEASE_REGISTRY' RELEASE_DOCKER_ARGS='${RELEASE_DOCKER_ARGS:-}' COSIGN_FLAGS='${COSIGN_FLAGS:-}' sh infrastructure/release/deploy.sh '$RELEASE_VERSION'"; }; then
    status=1
    break
  fi
done
remote "docker logout '$host' > /dev/null 2>&1" || true
exit $status
