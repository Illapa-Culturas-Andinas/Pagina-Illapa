# Inventario del contrato CMS para Royer

Estado: candidato técnico, sin aceptación de Royer. Corte de base `ffa567fa8346f4620090378218a1250e803dad3f` (PR #26 Draft). Este documento compara las necesidades de TER-22/24/26/27 y las plantillas reservadas de `apps/web/src/templates/` con la salida real de `apps/cms/src/public/`. No autoriza cambios en `apps/web` ni activa SEO o dominios.

| Necesidad del consumidor | Fuente editorial actual | Contrato público candidato | Estado y decisión |
| --- | --- | --- | --- |
| Home y hubs | `pages.pageKind`, cuerpo, relaciones y tres bloques | `content` de Pages, `details.sections`; `listing?model=pages` | Candidato parcial: Hero, CTA y grids no existen como bloques públicos. Definir catálogo con Royer. |
| TourPage (TER-22) | `tours`: duración, dificultad, itinerario, inclusiones, exclusiones, FAQ, grupo `cta`, referencias Media | `content` de Tours proyecta duración, itinerario, listas y FAQ | CTA y medios no se proyectan. No hay precio, disponibilidad ni itinerario comercial verificado. |
| DestinationPage (TER-24) | `destinations.parent`, descripción, relaciones con Tours/Pages | `content` aporta padre, breadcrumbs y relacionados; `listing` permite filtrar por taxonomía | La jerarquía de destinos está disponible por referencias, pero no hay endpoint de hijos ni agrupación editorial. |
| CategoryPage (TER-24) | `categories`: padre, descripción, orden, imagen e intención SEO | `listing?model=categories` entrega solo `slug` y `title`; `listing` acepta filtro `category` | **Decisión SEO pendiente:** una categoría no tiene pathname público ni DTO de hub. El filtro no basta para titular, describir y representar una CategoryPage jerárquica. |
| ArticlePage | `articles`: autor, tema, fuentes, fechas, cuerpo y relaciones | `content` de Articles y listados | Candidato; el renderer Lexical y diseño pertenecen a Royer. |
| Navegación, footer, breadcrumbs (TER-26) | `site-settings` y rutas publicadas | `settings` expone título, tagline, idioma, contacto y SEO publicados, más dos listas; `content` incluye breadcrumbs | Solo incluye destinos públicamente disponibles. Selector entre sitios requiere dominios verificados y equivalencias reales; branding avanzado no está modelado. |
| Experiencias | `experiences.activityIdentity`, relaciones | `content` y `listing` | Candidato, sin plantilla web documentada más allá de contenido relacionado. |
| Imágenes y galería | Media gobernados; `mediaReferences`; bloque `governed-image` de Pages | GET/HEAD `/public/v1/image` solo desde usos de bloque autorizados, con URL ligada a generación | No existe salida de imagen hero/galería para Tours o taxonomías. PDF permanece privado. No usar caché/CDN pública sin invalidación probada. |
| SEO editorial | `seo.title`, `description`, `indexIntent`, Open Graph de contenido; ajustes privados de sitio | `content.seo`; `settings.seo` expone campos opcionales del snapshot publicado; aceptación y compatibilidad pendientes | Canonical, hreflang, sitemap, robots y datos estructurados son de Royer, sujetos a dominio y contenido equivalente aprobados. |
| Cliente Next (TER-27) | DTO en `packages/contracts`, validadores y fixtures sintéticos | Cuatro rutas `/public/v1` con `no-store`, `noindex`, allowlist de `siteId` y 400/404/503 | Cliente generado valida entradas y respuestas runtime; Redocly valida OpenAPI 3.1. Persisten pruebas HTTP PostgreSQL de la nueva salida y aceptación de Royer. No importar `apps/cms/src/public/v1.ts` ni acceder a PostgreSQL. |

## Política de CategoryPage por decidir

Tres opciones compatibles con la arquitectura: (1) `pages` como hub editorial explícito que selecciona una categoría; mantiene rutas gobernadas pero necesita vínculo y proyección de término. (2) Ruta propia del término con claim y snapshot aprobado; añade migración y cambios de workflow/colisiones. (3) Detalle público por `slug` sin ruta servida por CMS; mantiene URL en Royer pero exige DTO de jerarquía, medios y SEO con identidad estable. Ninguna está aprobada. Hasta esa decisión, `categories` y `tags` son términos filtrables, no páginas indexables automáticas.

## Gates para cerrar TER-13

1. Acordar con Royer los DTO exactos de TourPage, CategoryPage, Home, navegación y medios. La aceptación debe quedar registrada por una persona, no inferida del CI.
2. Agregar solo proyecciones explícitas y validadas al servidor y a `packages/contracts`, con fixtures y pruebas reales PostgreSQL/REST/Local API. Las extensiones privadas siguen privadas.
3. Versionar OpenAPI y el cliente TypeScript desde el contrato real; comprobar respuestas, errores, headers y compatibilidad en CI.
4. Medir costo de consultas y bytes con volumen y concurrencia representativos; conservar `no-store` hasta demostrar invalidación de rutas y medios.

Fuentes verificadas: `apps/cms/src/collections/content/fields.ts`, `apps/cms/src/collections/SiteSettings.ts`, `apps/cms/src/public/{v1,catalog,projections,query,http,image}.ts`, `packages/contracts/public-{content,catalog}-v1.ts`, `apps/web/src/templates/{tour,destination,category,article}/README.md` y las descripciones vigentes de TER-22/24/26/27 en Linear. La matriz de estados del candidato está en `docs/architecture/CMS_RELEASE_CANDIDATE_STATUS.md`.
