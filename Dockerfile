# Una construcción y cinco imágenes, una por pieza:
#   cms  CMS (Payload + Next): panel compilado y su código (lo leen las migraciones y la siembra).
#   web  Solo el servidor ya compilado de la web (un contenedor por mercado).
#   api  Solo la API compilada con sus dependencias de producción.
#   images  Solo el servicio de imágenes compilado, con sus dependencias de producción.
#   backup  Las herramientas de respaldo; no lleva código de la plataforma.
# El contexto es el monorepo completo: comparten lockfile y contratos.

FROM node:26.15.1-bookworm-slim@sha256:91800df00693b328158b9ed5ed77eb28d63afdba500fed37789eed57dc17e214 AS node

# --- pnpm sin corepack (Node 26 ya no lo incluye) --------------------------------------
# El paquete de npm de pnpm no tiene dependencias. Se descarga una versión exacta y se comprueba su
# SHA-512 (el `integrity` del registro) antes de desempaquetarlo; npm se queda en esta etapa.
FROM node AS pnpm
ARG PNPM_VERSION=11.29.1
ARG PNPM_SHA512=c13adfdbf6ba9addb9714ca4dc9538819d49c16ed3f142ff1d509c259df825378f6884aa6c673b0c67ded5d08e7ca5e052393a4d638f72ef3981472989836c73
# pnpm lleva dentro node-tar 8.0.2, con avisos altos (CVE-2026-162048 y CVE-2026-162092): se cambia por
# la versión corregida, que tampoco tiene dependencias. Quitar cuando un pnpm 11 la traiga ya corregida.
ARG TAR_VERSION=8.1.12
ARG TAR_SHA512=e178d83d880b01b8e63f1717bffdc23543b768d275ef25616066c62e523b6549d3f4153c272db856cd7ee8884bcf1dc318f753a26d52364bafbd76e55f8087db
WORKDIR /tmp/pnpm
RUN npm pack --silent "pnpm@$PNPM_VERSION" "tar@$TAR_VERSION" \
    && echo "$PNPM_SHA512  pnpm-$PNPM_VERSION.tgz" | sha512sum -c - \
    && echo "$TAR_SHA512  tar-$TAR_VERSION.tgz" | sha512sum -c - \
    && mkdir /opt/pnpm && tar -xzf "pnpm-$PNPM_VERSION.tgz" -C /opt/pnpm --strip-components=1 --no-same-owner \
    && rm -r /opt/pnpm/dist/node_modules/tar && mkdir /opt/pnpm/dist/node_modules/tar \
    && tar -xzf "tar-$TAR_VERSION.tgz" -C /opt/pnpm/dist/node_modules/tar --strip-components=1 --no-same-owner

# --- Ejecución: Node y nada más (la web y la API no necesitan gestor de paquetes) --------
FROM node AS runtime
ENV NEXT_TELEMETRY_DISABLED=1
# Sin npm (nada lo usa y arrastra sus propias dependencias). Todo se construye y se ejecuta
# con el usuario sin privilegios `node`.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
    && mkdir -p /workspace /var/lib/cms/media && chown node:node /workspace /var/lib/cms/media
WORKDIR /workspace
USER node

# --- Base con pnpm: la construcción y el CMS (migraciones y siembra) -------------------
FROM runtime AS base
COPY --from=pnpm /opt/pnpm /opt/pnpm
USER root
RUN chmod -R a+rX /opt/pnpm && ln -s /opt/pnpm/bin/pnpm.mjs /usr/local/bin/pnpm && chmod a+x /opt/pnpm/bin/pnpm.mjs
USER node

# --- Construcción común ---------------------------------------------------------------
FROM base AS build
# Dependencias primero: esta capa solo se rehace cuando cambia el lockfile.
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/cms/package.json apps/cms/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node apps/api/package.json apps/api/
COPY --chown=node:node apps/images/package.json apps/images/
# Los paquetes compartidos se compilan al instalar (`prepare`): hace falta su código.
COPY --chown=node:node packages packages
RUN pnpm install --frozen-lockfile
COPY --chown=node:node . .
# El build no se conecta a la base de datos; los valores reales llegan al arrancar.
# Carpeta del dominio en la que se publica la web (`/es`); vacía, el dominio entero. Queda fija en la imagen.
ARG WEB_BASE_PATH=
RUN WEB_BASE_PATH="$WEB_BASE_PATH" PAYLOAD_SECRET=build-only DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build && rm -rf apps/cms/.next/cache
# La API y el servicio de imágenes, con solo sus dependencias de producción, listos para copiar.
RUN pnpm --filter @platform/api deploy --prod --legacy /tmp/api \
    && pnpm --filter @platform/images deploy --prod --legacy /tmp/images

# --- Web: el servidor autónomo de Next y sus estáticos --------------------------------
FROM runtime AS web
ARG WEB_BASE_PATH=
ENV NODE_ENV=production WEB_BASE_PATH=$WEB_BASE_PATH
COPY --from=build --chown=node:node /workspace/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /workspace/apps/web/.next/static ./apps/web/.next/static
CMD ["node", "apps/web/server.js"]

# --- API: código compilado, migraciones y contrato -------------------------------------
FROM runtime AS api
ENV NODE_ENV=production
COPY --from=build --chown=node:node /tmp/api ./apps/api
CMD ["node", "apps/api/dist/main.js"]

# --- Servicio de imágenes ---------------------------------------------------------------
FROM runtime AS images
ENV NODE_ENV=production
USER root
# El volumen nace de esta carpeta, con su dueño.
RUN mkdir -p /var/lib/images && chown node:node /var/lib/images
USER node
COPY --from=build --chown=node:node /tmp/images ./apps/images
CMD ["node", "apps/images/dist/main.js"]

# --- CMS: panel compilado y código de las colecciones ----------------------------------
# Conserva la estructura del espacio de trabajo: el panel compilado enlaza sus dependencias
# por rutas relativas. No lleva la web, la API ni la caché de compilación.
FROM base AS cms
ENV NODE_ENV=production
COPY --from=build --chown=node:node /workspace/package.json /workspace/pnpm-lock.yaml /workspace/pnpm-workspace.yaml ./
COPY --from=build --chown=node:node /workspace/node_modules ./node_modules
COPY --from=build --chown=node:node /workspace/packages ./packages
COPY --from=build --chown=node:node /workspace/apps/cms ./apps/cms
WORKDIR /workspace/apps/cms
CMD ["pnpm", "start"]

# --- Respaldos: el cliente de PostgreSQL, cifrado (age) y copia a un almacén S3 (rclone) ---
# Sobre Alpine y no sobre la imagen del servidor de PostgreSQL: esta solo necesita el cliente, y la del
# servidor arrastra herramientas que aquí no se usan. El cliente es de la misma versión mayor que el servidor.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS backup
RUN apk upgrade --no-cache && apk add --no-cache postgresql17-client age rclone
