# Una sola imagen para los tres servicios (CMS, web y API) y para las migraciones.
# El contexto es el monorepo completo: los tres comparten lockfile y contratos.
FROM node:24.22.1-bookworm-slim

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
WORKDIR /workspace

RUN corepack enable && corepack prepare pnpm@11.28.11 --activate

# Dependencias primero: esta capa solo se rehace cuando cambia el lockfile.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/cms/package.json apps/cms/
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile

COPY . .

# El build no se conecta a la base de datos; los valores reales llegan al arrancar.
RUN PAYLOAD_SECRET=build-only DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build \
    # `output: standalone` de la web no incluye los estáticos: se copian junto al servidor.
    && cp -r apps/web/.next/static apps/web/.next/standalone/apps/web/.next/static

ENV NODE_ENV=production
