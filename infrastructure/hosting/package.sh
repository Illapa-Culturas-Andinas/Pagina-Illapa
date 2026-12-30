#!/bin/sh
# Prepara en el servidor el paquete de las webs para el alojamiento aparte: la web compilada, sacada de la
# imagen que deploy.sh ya bajó y comprobó, y los guiones que la instalan. El CMS lo sirve en
# /api/webs/release y /api/webs/package a quien tenga CMS_READER_SECRET. No lleva secretos ni configuración.
#   sh infrastructure/hosting/package.sh <imagen web por digest> <versión>
set -eu
image="${1:?}" version="${2:?}"
cd "$(dirname "$0")/../.."
umask 022
mkdir -p webs-fuera
work="$(mktemp -d)"
trap 'rm -rf "$work" webs-fuera/*.partial' EXIT
container="$(docker create "$image")"
docker cp --quiet "$container:/workspace" "$work/web"
docker rm "$container" > /dev/null
cp infrastructure/hosting/app.cjs infrastructure/hosting/install.sh infrastructure/hosting/update.sh "$work/"
name="webs-$version.tar.gz"
tar -czf "webs-fuera/$name.partial" -C "$work" web app.cjs install.sh update.sh
sum="$(sha256sum "webs-fuera/$name.partial" | cut -d' ' -f1)"
mv "webs-fuera/$name.partial" "webs-fuera/$name"
# El paquete, antes que el aviso: nadie ve una versión que aún no se puede bajar.
printf '{"version":"%s","sha256":"%s"}\n' "$version" "$sum" > webs-fuera/release.json.partial
mv webs-fuera/release.json.partial webs-fuera/release.json
for old in webs-fuera/webs-*.tar.gz; do [ "$old" = "webs-fuera/$name" ] || rm -f "$old"; done
echo "webs: paquete de la versión $version listo para el alojamiento"
