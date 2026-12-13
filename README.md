# Illapa Culturas Andinas — plataforma digital

> `main` incorpora la estabilización del [PR #28](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/28), fusionado en `40b3cb18b276d5e63aeeccfdddf9e39711399853`. La candidata del MVP, `agent/illapa-cms-restructure` ([PR #29](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/29)), continúa en borrador con base en `main`. La aceptación funcional y técnica se realiza sobre el SHA final publicado; no hay despliegue de producción autorizado.

Este repositorio es **solo de Illapa**, independiente de TERANDES.

## Organización

- `apps/web`: Next.js, una base de código, sitios por mercado en `src/sites`, plantillas compartidas en `src/templates`, componentes en `src/components`.
- `apps/cms`: Payload sobre PostgreSQL, fuente de contenidos y gobierno editorial por sitio.
- `apps/api`: NestJS + Fastify, inicializado sin proveedores externos activos.
- `packages`: contratos y librerías cuando haya necesidad real; `packages/templates` reservado para un segundo consumidor.
- `infrastructure/deployment/markets`: espacios para despliegues independientes de inglés, español y portugués.
- `docs`: ADR, límites, SEO internacional y runbooks.

## Acuerdo de negocio

Christian indicó que blogs, tours, destinos y categorías deben compartir estructura; las portadas y excepciones pueden tener variaciones sutiles.
El primer sitio será **inglés**. `andeancultures.com` e `illapaandeancultures.com` son candidatos sin aprobación ni verificación. La web actual es referencia comercial, UX y SEO; no se migrará contenido de WordPress.

## Instalación local

Para instalar únicamente el CMS y PostgreSQL en Windows, siga la [instalación limpia con Docker Desktop](infra/local/cms/README.md). El procedimiento prepara el esquema, instala la clave de atestación y aprovisiona el administrador inicial con credenciales de alcance local. Los sitios se crean explícitamente desde el panel.

Para trabajar con el frontend o la API desde el host, use Node.js 24.22.1 en la línea 24 y pnpm 11.28.11.

```powershell
corepack enable
corepack prepare pnpm@11.28.11 --activate
pnpm install --frozen-lockfile
pnpm dev:web
# En otra terminal, si se necesita la API: pnpm dev:api
```

Puertos locales iniciales: web 3000, CMS 3001, API 3002.

## Estado y restricciones

La candidata consolida Páginas unificadas, categorías jerárquicas por sitio, autoridad configurable y plantillas globales vinculadas. El [MVP del CMS](docs/content-model/MVP-SPEC.md) recoge las decisiones vigentes y los criterios de aceptación. Los contratos publicados mantienen v1 para compatibilidad y usan v2 para las entregas del modelo unificado.

El frontend sirve `/`, `/es/` y `/pt/` en desarrollo con **noindex**. La aprobación de dominios, indexación, canonicals, hreflang, redirecciones, DNS y despliegues por mercado queda pendiente.

Linear es la fuente operativa de tareas. Leonardo es responsable de arquitectura, CMS, PostgreSQL, seguridad y contratos; Royer, de frontend público, componentes, SEO técnico y despliegues frontend.
Leer `docs/adr/ADR-002-multi-market-frontend.md`, `docs/architecture/MULTI_MARKET.md` y `docs/seo/INTERNATIONAL.md`.
