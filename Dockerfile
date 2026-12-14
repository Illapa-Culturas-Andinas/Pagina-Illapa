# Una sola imagen para el CMS, la web (un contenedor por mercado), la API y las migraciones.
# El contexto es el monorepo completo: comparten lockfile y contratos.
FROM node:24.24.0-bookworm-slim

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/usr/local/share/corepack \
    NEXT_TELEMETRY_DISABLED=1

# Todo se construye y se ejecuta con el usuario sin privilegios `node`.
RUN corepack enable && corepack prepare pnpm@11.28.11 --activate && chmod -R a+rX "$COREPACK_HOME" \
    && mkdir -p /workspace /var/lib/illapa/media && chown node:node /workspace /var/lib/illapa/media
WORKDIR /workspace
USER node

# Dependencias primero: esta capa solo se rehace cuando cambia el lockfile.
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY --chown=node:node apps/cms/package.json apps/cms/
COPY --chown=node:node apps/web/package.json apps/web/
COPY --chown=node:node apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile

COPY --chown=node:node . .

# El build no se conecta a la base de datos; los valores reales llegan al arrancar.
RUN PAYLOAD_SECRET=build-only DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build \
    # `output: standalone` de la web no incluye los estáticos: se copian junto al servidor.
    && cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static

ENV NODE_ENV=production
