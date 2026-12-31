#!/bin/sh
# Despliega una versión publicada en este servidor: baja sus imágenes, comprueba su firma, hace un
# respaldo, las fija por digest en el .env y recrea los servicios. Si no arrancan sanos, vuelve a las
# imágenes anteriores. Lo lanza el flujo de publicación por SSH, que antes envía estos archivos; a mano:
#   RELEASE_REGISTRY=ghcr.io/organizacion/repositorio sh infrastructure/release/deploy.sh 1.4.0
# Necesita el .env del servidor y una sesión de `docker login` en ese registro.
# Volver atrás cambia las imágenes, no la base: las migraciones ya aplicadas se quedan (ver docs/OPERACION.md).
set -eu
version="${1:?Indique la versión, p. ej. 1.4.0}"
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$' || { echo "versión no válida: $version" >&2; exit 1; }
cd "$(dirname "$0")/../.."
. infrastructure/release/tools.sh
work="$(mktemp -d)"
# Ajustes que envía ship.sh (el correo saliente, con su contraseña): solo viven lo que dura el despliegue.
incoming=.env.incoming
trap 'rm -rf "$work" "$incoming"' EXIT
env_file="${RELEASE_ENV_FILE:-.env}"
public_key="${RELEASE_PUBLIC_KEY:-infrastructure/release/cosign.pub}"
[ -f "$public_key" ] || { echo "falta la clave pública de firma ($public_key)" >&2; exit 1; }
[ -f "$env_file" ] || { echo "falta $env_file: cree la configuración del servidor antes de desplegar" >&2; exit 1; }
registry="${RELEASE_REGISTRY:-$(sed -n 's/^RELEASE_REGISTRY=//p' "$env_file" | tail -1)}"
[ -n "$registry" ] || { echo "defina RELEASE_REGISTRY (en el entorno o en $env_file)" >&2; exit 1; }

# Nada cambia en el servidor hasta que las seis imágenes están bajadas y con firma válida.
for target in $images; do
  ref="$registry/$target"
  docker pull --quiet "$ref:$version" > /dev/null
  pinned="$(docker image inspect --format '{{range .RepoDigests}}{{println .}}{{end}}' "$ref:$version" | grep -F "$ref@" | head -1)"
  [ -n "$pinned" ] || { echo "no se pudo leer el digest de $ref:$version" >&2; exit 1; }
  # shellcheck disable=SC2086
  RELEASE_DOCKER_ARGS="${RELEASE_DOCKER_ARGS:-} -v $(realpath "$public_key"):/cosign.pub:ro" \
    tool "$COSIGN_IMAGE" verify --key /cosign.pub --insecure-ignore-tlog=true ${COSIGN_FLAGS:-} "$pinned" > /dev/null 2>"$work/verify" \
    || { cat "$work/verify" >&2; echo "firma no válida: $pinned. No se despliega." >&2; exit 1; }
  echo "$(echo "$target" | tr '[:lower:]' '[:upper:]')_IMAGE=$pinned" >> "$work/images"
done

# Respaldo antes de cambiar nada, si la plataforma ya está en marcha.
if [ -n "$(docker compose ps --quiet --status running backup 2> /dev/null)" ]; then
  docker compose exec -T backup sh /scripts/backup.sh
fi

# .env.previous solo guarda la versión anterior y este despliegue lo sustituye. Si trae ajustes de correo, se
# conserva una vez el que había, por si la instancia tenía buzón propio.
if [ -s "$incoming" ] && [ -f "$env_file.previous" ] && [ ! -e "$env_file.correo-anterior" ]; then
  cp -p "$env_file.previous" "$env_file.correo-anterior"
  ! grep -q '^SMTP_HOST=.' "$env_file.correo-anterior" || echo "el correo saliente anterior queda en $env_file.correo-anterior"
fi
cp -p "$env_file" "$env_file.previous"
# Una pieza nueva no tiene versión anterior: al volver atrás se usa esta. Sin imagen, Compose no arrancaría nada.
while read -r line; do
  grep -q "^${line%%=*}=" "$env_file.previous" || echo "$line" >> "$env_file.previous"
done < "$work/images"
{ grep -Ev '^(CMS|WEB|API|IMAGES|BACKUP|ASSISTANT)_IMAGE=|^RELEASE_VERSION=' "$env_file.previous"; cat "$work/images"; echo "RELEASE_VERSION=$version"; } > "$work/env"
if [ -s "$incoming" ]; then
  # Cada ajuste enviado sustituye al que hubiera con ese nombre; lo demás no cambia.
  cut -d= -f1 "$incoming" | sed 's/.*/^&=/' > "$work/names"
  { grep -Ev -f "$work/names" "$work/env"; cat "$incoming"; } > "$work/merged"
  mv "$work/merged" "$work/env"
fi
cat "$work/env" > "$env_file"

# Imágenes de versiones anteriores: se conservan la desplegada y la de .env.previous (la de volver atrás).
# Sin -f: docker no borra las que use algún contenedor, también de otra instalación del mismo servidor.
prune_old_images() {
  keep="$(grep -hE '^(CMS|WEB|API|IMAGES|BACKUP|ASSISTANT)_IMAGE=' "$env_file" "$env_file.previous" | cut -d= -f2- \
    | while read -r ref; do docker image inspect --format '{{.Id}}' "$ref" 2> /dev/null || true; done)"
  for target in $images; do
    docker image ls --no-trunc --format '{{.ID}}' "$registry/$target" | sort -u | while read -r id; do
      echo "$keep" | grep -qxF "$id" || docker rmi "$id" > /dev/null 2>&1 || true
    done
  done
}

# El CMS sirve desde esta carpeta el paquete de las webs para otro alojamiento (WEBS_PACKAGE=true). Se crea antes
# de arrancar: si no, la crearía Docker como root.
mkdir -p webs-fuera

if docker compose up -d --no-build --wait --wait-timeout "${RELEASE_WAIT_SECONDS:-600}"; then
  prune_old_images
  # Después del CMS y la API de su misma versión. Se recoge en el alojamiento con infrastructure/hosting/update.sh.
  [ "$(sed -n 's/^WEBS_PACKAGE=//p' "$env_file" | tail -1)" != true ] || sh infrastructure/hosting/package.sh "$(sed -n 's/^WEB_IMAGE=//p' "$env_file" | tail -1)" "$version"
  echo "desplegada la versión $version"
else
  echo "la versión $version no arrancó sana: se vuelve a la anterior" >&2
  docker compose ps -a >&2 || true
  cat "$env_file.previous" > "$env_file"
  docker compose up -d --no-build --wait --wait-timeout "${RELEASE_WAIT_SECONDS:-600}" >&2 || echo "la versión anterior tampoco arrancó sana: revise docker compose ps" >&2
  exit 1
fi
