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
#   SMTP_PASSWORD                                    contraseña del buzón de cada correo.<instancia>.env
#   HOSTING_PUBLIC_KEY                               clave pública del alojamiento de las webs (opcional)
#   PRINCIPAL_ADMIN_EMAIL                            su administrador principal (opcional)
#   INQUIRY_NOTIFY_TO                                correos que reciben los formularios, separados por comas (opcional)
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

# Ajustes de correo que deploy.sh incorpora al .env de una instancia: los de correo.<carpeta>.env, si existe.
# Cada una es una marca: nunca recibe los de otra. La contraseña viaja por la entrada de SSH, no en la orden.
case "${SMTP_PASSWORD:-}" in
  *\'* | *\\* | *"
"*) echo "la contraseña del correo no puede llevar comillas simples, barras invertidas ni saltos de línea" >&2; exit 1 ;;
esac
if [ -n "${PRINCIPAL_ADMIN_EMAIL:-}" ]; then
  echo "$PRINCIPAL_ADMIN_EMAIL" | grep -Eq '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$' || { echo "correo del administrador principal no válido" >&2; exit 1; }
fi
# Una lista mal escrita no se despliega: la API descartaría esos correos sin avisar.
INQUIRY_NOTIFY_TO="$(printf '%s' "${INQUIRY_NOTIFY_TO:-}" | tr -d ' ')"
if [ -n "$INQUIRY_NOTIFY_TO" ]; then
  echo "$INQUIRY_NOTIFY_TO" | grep -Eq '^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+(,[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+)*$' || { echo "correos de los formularios no válidos" >&2; exit 1; }
fi
mail_settings() {
  file="infrastructure/release/correo.$(basename "$1").env"
  [ -f "$file" ] || return 0
  if ! grep -q '^SMTP_HOST=.' "$file"; then
    # Sin servidor: el correo queda apagado, también si antes tenía uno.
    grep -E '^SMTP_(HOST|USER|FROM)=' "$file"
    echo 'SMTP_PASSWORD='
  elif [ -n "${SMTP_PASSWORD:-}" ]; then
    grep -E '^SMTP_(HOST|PORT|USER|FROM)=' "$file"
    [ -z "${PRINCIPAL_ADMIN_EMAIL:-}" ] || echo "PRINCIPAL_ADMIN_EMAIL=$PRINCIPAL_ADMIN_EMAIL"
    [ -z "$INQUIRY_NOTIFY_TO" ] || echo "INQUIRY_NOTIFY_TO=$INQUIRY_NOTIFY_TO"
    # Va entre comillas simples en el .env: Compose la lee tal cual, también con $ o #.
    printf "SMTP_PASSWORD='%s'\n" "$SMTP_PASSWORD"
  fi
}

case "${HOSTING_PUBLIC_KEY:-}" in *[!A-Za-z0-9+/=]*) echo "HOSTING_PUBLIC_KEY no es base64" >&2; exit 1 ;; esac
printf '%s' "$REGISTRY_TOKEN" | remote "docker login '$host' -u '$REGISTRY_USER' --password-stdin > /dev/null 2>&1"
# Una instancia tras otra; si una falla (y vuelve a su versión anterior), las siguientes no se tocan.
status=0
for path in $SSH_PATH; do
  echo "== $path"
  mail_settings "$path" > "$dir/settings"
  [ ! -s "$dir/settings" ] || echo "correo saliente: el de correo.$(basename "$path").env"
  # Direcciones de las webs en su alojamiento: las de webs.<carpeta>.env, si existe.
  webs="infrastructure/release/webs.$(basename "$path").env"
  [ ! -f "$webs" ] || grep -E '^[A-Z_]+=' "$webs" >> "$dir/settings"
  [ ! -f "$webs" ] || [ -z "${HOSTING_PUBLIC_KEY:-}" ] || echo "WEBS_PUBLIC_KEY=$HOSTING_PUBLIC_KEY" >> "$dir/settings"
  # Se copian sobre lo que hay, sin sustituir carpetas: los contenedores en marcha las tienen montadas.
  if ! { git archive --format=tar HEAD compose.yaml compose.edge.yaml .env.example infrastructure \
    | remote "mkdir -p '$path/.incoming' && tar -x -C '$path/.incoming' && cd '$path' && cp -a .incoming/. . && rm -rf .incoming" \
    && remote "umask 077 && cat > '$path/.env.incoming'" < "$dir/settings" \
    && remote "cd '$path' && RELEASE_REGISTRY='$RELEASE_REGISTRY' RELEASE_DOCKER_ARGS='${RELEASE_DOCKER_ARGS:-}' COSIGN_FLAGS='${COSIGN_FLAGS:-}' sh infrastructure/release/deploy.sh '$RELEASE_VERSION'"; }; then
    status=1
    break
  fi
done
remote "docker logout '$host' > /dev/null 2>&1" || true
exit $status
