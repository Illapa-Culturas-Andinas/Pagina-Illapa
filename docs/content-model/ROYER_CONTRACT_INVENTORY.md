# Inventario del contrato CMS para Royer

Estado: **candidato técnico, sin aceptación de Royer**. Compara las necesidades de TER-22/24/26/27 y las plantillas reservadas de `apps/web/src/templates/` con la salida real de `apps/cms/src/public/`. No autoriza cambios en `apps/web` ni activa SEO, indexación o dominios. El detalle de parámetros y errores está en [TER-13-OPENAPI.md](TER-13-OPENAPI.md).

| Necesidad del consumidor | Fuente editorial | Contrato público candidato | Límite o decisión abierta |
| --- | --- | --- | --- |
| Home y páginas comerciales | `pages.pageKind`, cuerpo, relaciones y bloques `prose`, `selection`, `governed-image`, `hero`, `cta`, `gallery` | `content` → `details.sections` | El CTA solo enlaza contenido interno publicado; si deja de estar disponible, el bloque se omite. Sin bloques de precios, testimonios, FAQ de página ni formularios. |
| Portada, galería e imagen social | `mediaReferences` con uso `hero` (máx. 1), `gallery`, `social` (máx. 1) | `content.media.{hero,gallery,social}` en los cinco modelos, con `alt` por uso | Retirar un medio referenciado deja la ficha completa en 404 hasta corregirla. PDF permanece privado. |
| TourPage (TER-22) | `tours`: duración, dificultad, itinerario, inclusiones, exclusiones, FAQ, CTA | `details` incluye `cta.label` solo si hay evidencia de verificación registrada | Referencia comercial y evidencia son privadas. **Pendiente:** qué hace el botón (consulta TER-28/TER-32), precio, disponibilidad y reserva. No existen en el modelo. |
| DestinationPage (TER-24) | `destinations.parent`, descripción, relaciones | `details.parent`, `breadcrumbs`, `details.children` (hasta 100, `childrenTruncated`) y `listing?model=…&related=<pathname>` para agrupar tours, guías y subdestinos | El orden de hijos es por ruta; no hay orden editorial. |
| CategoryPage (TER-24) | `categories`/`tags`: padre, descripción, orden, imagen, intención SEO | `term?model&slug` (descripción, imagen, intención, ancestros, hijos ordenados); `listing` de términos con `parent`; `listing?category=` para su contenido | **Decisión SEO pendiente:** el término no tiene ruta propia ni autoriza indexación. Elegir entre hub `pages` explícito, ruta propia con claim y aprobación, o URL gestionada por la web. |
| ArticlePage | autor, tema, fuentes, fechas, cuerpo, relaciones | `content` y `listing` | Las URL de fuentes con credenciales se rechazan. Renderer Lexical y diseño pertenecen a Royer. |
| Navegación, footer, branding por mercado (TER-26/40) | `site-settings`: marca, tagline, logotipo, contacto, SEO, menús con un nivel de submenú | `settings`: `locale`, `market`, `logo`, menús con `children`, contacto y SEO publicados | Sin colores, tipografías, favicon, redes sociales ni selector entre sitios (requiere dominios verificados y equivalencias reales). Un padre no disponible oculta su submenú. |
| Experiencias | `experiences.activityIdentity`, relaciones, medios | `content`, `listing`, `related` | Sin plantilla web documentada. |
| Imágenes | Medios gobernados publicados, con licencia y sin retirada | URL relativas `/public/v1/image?...` para bloques, medios editoriales, logotipo y términos; variantes `original`, `card`, `hero` | `no-store`: no usar `next/image` ni CDN hasta tener invalidación probada. Las URL cambian al republicar. |
| SEO editorial | `seo` de contenido y de ajustes | `content.seo`, `settings.seo`, `term.indexIntent` | Canonical, hreflang, sitemap, robots y datos estructurados dependen de dominio y decisiones aún no aprobadas. |
| Cliente Next (TER-27) | `packages/contracts` | Cinco rutas `/public/v1`, OpenAPI 3.1, cliente generado con validación en runtime | No importar `apps/cms/src/**` ni acceder a PostgreSQL. |

## Decisiones que requieren una persona

| # | Decisión | Quién | Mientras tanto |
| --- | --- | --- | --- |
| D1 | Aceptar o corregir los DTO de este candidato | Royer | Contrato no estable; se puede construir con fixtures. |
| D2 | Política de URL e indexación de categorías y etiquetas | Leonardo, Royer, SEO (TER-16) | Solo datos; sin ruta ni indexación. |
| D3 | Acción comercial del CTA de Tour y destino de Ventas | Leonardo, Ventas (TER-32/28) | Solo etiqueta; sin envío. |
| D4 | Si se publica algún precio o disponibilidad y de qué fuente verificada | Leonardo, Operaciones | No se modelan. |
| D5 | Identidad visual adicional (colores, favicon, redes) | Royer, marca | Solo logotipo. |
| D6 | Dominios, canonical y hreflang | Leonardo (TER-7) | `noindex`. |
| D7 | Estrategia de caché e invalidación | Leonardo, Royer | `no-store`. |

## Gates para cerrar TER-13

1. Aceptación registrada de D1 por una persona; el CI no la sustituye.
2. Resolver D2 y D3, o aceptar explícitamente entregar sin ellas.
3. Revisión independiente del HEAD final.
4. Rendimiento medido y aceptado: ver [PUBLIC_READ_PERFORMANCE.md](../runbooks/PUBLIC_READ_PERFORMANCE.md); no hay límite de tasa en el servicio.

Fuentes: `apps/cms/src/collections/content/{fields,blocks,fieldGroups}.ts`, `apps/cms/src/collections/SiteSettings.ts`, `apps/cms/src/public/`, `packages/contracts/`, plantillas reservadas de `apps/web/src/templates/` y TER-22/24/26/27 en Linear. La matriz del candidato está en `docs/architecture/CMS_RELEASE_CANDIDATE_STATUS.md`.
