# Illapa Culturas Andinas — plataforma digital

> Estado: `main` contiene TER-8/9/10; el candidato `agent/illapa-cms-release-candidate` consolida los PR Draft #10-25. No hay despliegue a produccion.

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
El primer sitio será **inglés**. `andeancultures.com` e `illapaandeancultures.com` son candidatos sin aprobación ni verificación. La web actual es referencia comercial, UX y SEO; no se migrará contenido de WordPress.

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

El frontend sirve rutas locales `/`, `/es/`, `/pt/` como demostracion. No hay dominios aprobados ni despliegues por mercado. `main` tiene modelos editoriales y aislamiento por sitio; el candidato incorpora taxonomias, medios, ajustes y lectura publica limitada. Ninguna de esas ampliaciones esta fusionada o desplegada.
El frontend está intencionalmente **noindex** y no tiene contenido turístico real.

Linear es la fuente operativa de tareas. Leonardo es responsable de arquitectura, CMS, PostgreSQL, seguridad y contratos; Royer, de frontend público, componentes, SEO técnico y despliegues frontend.
Leer `docs/adr/ADR-002-multi-market-frontend.md`, `docs/architecture/MULTI_MARKET.md` y `docs/seo/INTERNATIONAL.md`.
