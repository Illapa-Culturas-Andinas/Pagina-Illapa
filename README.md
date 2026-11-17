# Illapa Culturas Andinas — plataforma digital

> Estado: estructura multisitio en rama de desarrollo; no hay despliegue a producción.

Este repositorio es **solo de Illapa**, independiente de TERANDES.

## Organización

- `apps/web`: Next.js, una base de código, sitios por mercado en `src/sites`, plantillas compartidas en `src/templates`, componentes en `src/components`.
- `apps/cms`: Payload sobre PostgreSQL. Será la fuente central de contenidos y gobierno editorial para todos los mercados de Illapa.
- `apps/api`: NestJS + Fastify, inicializado sin proveedores externos activos.
- `packages`: contratos y librerías cuando haya necesidad real; `packages/templates` reservado para un segundo consumidor.
- `infrastructure/deployment/markets`: espacios para despliegues independientes de inglés, español y portugués.
- `docs`: ADR, límites, SEO internacional y runbooks.

## Acuerdo de negocio

Christian indicó que blogs, tours, destinos y categorías deben compartir estructura; las portadas y excepciones pueden tener variaciones sutiles.
El piloto inicial será **inglés**. `andeancultures.com` es un dominio candidato que requiere aprobación formal.

## Requisitos locales

- Node.js 24.22.1 o superior en la línea 24; pnpm 11.28.11; Docker y PostgreSQL local.

```sh
corepack enable
corepack prepare pnpm@11.28.11 --activate
pnpm install --frozen-lockfile
cp apps/cms/.env.example apps/cms/.env
docker compose -f infrastructure/docker/compose.dev.yaml up -d
pnpm dev:web
# En terminales adicionales: pnpm dev:cms y pnpm dev:api
```

Puertos locales iniciales: web 3000, CMS 3001, API 3002.

## Estado y restricciones

El PR de bootstrap instala la base técnica; este PR añade carpetas por mercados y plantillas.
Por ahora el frontend aún sirve rutas locales `/`, `/es/`, `/pt/`. No existe despliegue de varios dominios, ni publicación multisitio en Payload, ni migración SEO.
El frontend está intencionalmente **noindex** y no tiene contenido turístico real.

No mezclar en `main` hasta revisar la secuencia de PRs y tener CI verde.
Leer `docs/adr/ADR-002-multi-market-frontend.md`, `docs/architecture/MULTI_MARKET.md` y `docs/seo/INTERNATIONAL.md`.
