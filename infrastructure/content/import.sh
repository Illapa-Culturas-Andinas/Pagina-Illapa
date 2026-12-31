#!/bin/sh
# Trae a un servidor las páginas de WordPress de los idiomas que se pidan (docs/MIGRACION.md). Solo añade: lo que
# ya está en el CMS no se toca, y los demás idiomas tampoco. Lo ejecuta .github/workflows/content.yml.
#   CONTENT_COPY                          carpeta con la copia (snapshot.json, html/ y correcciones.json)
#   CONTENT_LOCALES                       idiomas, separados por comas (es,pt)
#   CONTENT_SITES                         sitios que se crean si faltan (illapa-es=https://es.ejemplo.com …)
#   CONTENT_LINK                          en su lugar, mercados que ya tenían páginas y se unen a las traídas (en)
#   CONTENT_DRY_RUN                       «true»: solo escribe el informe
#   SSH_HOST, SSH_USER, SSH_PATH, SSH_KEY, SSH_KNOWN_HOSTS, SSH_PORT   servidor y carpeta de la instancia
# El informe queda en CONTENT_COPY/informe.json.
set -eu
: "${CONTENT_COPY:?}" "${CONTENT_LOCALES:?}" "${SSH_HOST:?}" "${SSH_USER:?}" "${SSH_PATH:?}" "${SSH_KEY:?}" "${SSH_KNOWN_HOSTS:?}"
# Todo esto va en órdenes remotas: nada de caracteres especiales.
check() { echo "$2" | grep -Eq "$3" || { echo "$1 no es válido: $2" >&2; exit 1; }; }
check SSH_PATH "$SSH_PATH" '^/[A-Za-z0-9/_.-]+$'
check CONTENT_LOCALES "$CONTENT_LOCALES" '^(en|es|pt)(,(en|es|pt))*$'
check CONTENT_LINK "${CONTENT_LINK:-}" '^((en|es|pt)(,(en|es|pt))*)?$'
check CONTENT_SITES "${CONTENT_SITES:-}" '^[a-z0-9:/.= -]*$'
check CONTENT_DRY_RUN "${CONTENT_DRY_RUN:-false}" '^(true|false)$'
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
umask 077
printf '%s\n' "$SSH_KEY" > "$dir/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$dir/known_hosts"
remote() {
  ssh -i "$dir/key" -p "${SSH_PORT:-22}" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o ServerAliveInterval=30 -o UserKnownHostsFile="$dir/known_hosts" "$SSH_USER@$SSH_HOST" "$@"
}
copy="$SSH_PATH/.contenido"
trap 'remote "rm -rf '"'$copy'"'" || true; rm -rf "$dir"' EXIT
# El contenedor corre sin privilegios: la carpeta tiene que dejarle escribir el informe.
tar -czf - -C "$CONTENT_COPY" . | remote "rm -rf '$copy' && mkdir -p '$copy' && tar -xzf - -C '$copy' && chmod -R a+rX '$copy' && chmod a+rwx '$copy'"
# Respaldo antes de escribir. Sin él no se sigue.
[ "${CONTENT_DRY_RUN:-false}" = true ] || remote "cd '$SSH_PATH' && docker compose exec -T backup sh /scripts/backup.sh"
status=0
remote "cd '$SSH_PATH' && docker compose run --rm -T --no-deps -v '$copy:/contenido' -e WORDPRESS_SNAPSHOT=/contenido \
  -e WORDPRESS_LOCALES='$CONTENT_LOCALES' -e WORDPRESS_SITES='${CONTENT_SITES:-}' -e WORDPRESS_LINK='${CONTENT_LINK:-}' -e WORDPRESS_NAVIGATION=true \
  -e WORDPRESS_DRY_RUN='${CONTENT_DRY_RUN:-false}' cms pnpm wordpress:import" || status=1
remote "cat '$copy/informe.json'" > "$CONTENT_COPY/informe.json" || status=1
exit $status
