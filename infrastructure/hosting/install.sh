#!/bin/sh
# Activa una versión de las webs en el alojamiento. Se ejecuta allí, desde la carpeta recién bajada
# (update.sh): instala cada mercado en su carpeta, lo reinicia y comprueba que responde; si no, lo deja en la
# versión anterior. No necesita más que un shell, tar y curl.
#   sh install.sh <versión> <carpeta de las webs> <mercado=dirección>…
set -eu
version="$1" root="$2"
shift 2
incoming="$(cd "$(dirname "$0")" && pwd)"
tries="${HOSTING_TRIES:-20}"

activate() { # carpeta del mercado, versión
  ln -sfn "releases/$2" "$1/current.next"
  mv -Tf "$1/current.next" "$1/current"
  mkdir -p "$1/tmp"
  # Así pide cPanel (Passenger y LiteSpeed) que la aplicación se reinicie.
  touch "$1/tmp/restart.txt"
}
healthy() { # dirección
  # El reinicio llega con la primera petición: un margen para no dar por buena la versión que se va.
  sleep 2
  count=0
  while [ "$count" -lt "$tries" ]; do
    curl -fsS --max-time 10 -o /dev/null "$1/robots.txt" 2> /dev/null && return 0
    count=$((count + 1))
    sleep 3
  done
  return 1
}

for market in "$@"; do
  site="${market%%=*}" url="${market#*=}"
  dir="$root/$site"
  mkdir -p "$dir/releases"
  previous="$(readlink "$dir/current" 2> /dev/null || true)"
  previous="${previous##*/}"
  rm -rf "$dir/releases/$version.partial"
  # Cada mercado lleva su copia: Next guarda en ella su caché, que no puede compartirse.
  cp -a "$incoming/web" "$dir/releases/$version.partial"
  if [ "$previous" != "$version" ]; then
    rm -rf "${dir:?}/releases/$version"
    mv "$dir/releases/$version.partial" "$dir/releases/$version"
  else
    rm -rf "$dir/releases/$version.partial"
  fi
  [ ! -f "$dir/web.env" ] || cp -p "$dir/web.env" "$dir/web.env.previous"
  cp "$incoming/env/$site" "$dir/web.env" && chmod 600 "$dir/web.env"
  cp "$incoming/app.cjs" "$dir/app.js"
  activate "$dir" "$version"
  if healthy "$url"; then
    echo "$site: versión $version en $url"
  else
    echo "$site: la versión $version no responde en $url" >&2
    if [ -n "$previous" ] && [ -d "$dir/releases/$previous" ]; then
      [ ! -f "$dir/web.env.previous" ] || cp -p "$dir/web.env.previous" "$dir/web.env"
      activate "$dir" "$previous"
      [ "$previous" = "$version" ] || rm -rf "${dir:?}/releases/$version"
      echo "$site: se vuelve a la versión $previous" >&2
    fi
    exit 1
  fi
  # Se conservan la activa y la anterior: el alojamiento limita el número de archivos.
  for old in "$dir"/releases/*; do
    case "${old##*/}" in "$version" | "$previous") ;; *) rm -rf "$old" ;; esac
  done
done
