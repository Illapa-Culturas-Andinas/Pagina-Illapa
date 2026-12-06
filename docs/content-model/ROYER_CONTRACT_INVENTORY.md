# Inventario del contrato CMS para Royer

Estado (27/11/2026): **candidato técnico, sin aceptación de Royer**. Contrato público `1.2.0`, aún no estable. Compara las necesidades de TER-22/24/26/27 y las plantillas reservadas de `apps/web/src/templates/` con la salida real de `apps/cms/src/public/`. No autoriza cambios en `apps/web` ni activa SEO, indexación o dominios. El detalle de parámetros, errores y versiones está en [TER-13-OPENAPI.md](TER-13-OPENAPI.md).

## Reparto de responsabilidades (code-first)

| Parte | Decide |
| --- | --- |
| `apps/web` (Next.js) | Plantillas, composición, componentes, CSS, colores, tipografías, responsive, accesibilidad y navegación de presentación, versionados en código |
| `apps/cms` (Payload) | Datos, contenido estructurado, medios, taxonomías y flujo editorial |
| `apps/api` (NestJS/Fastify) | Lógica e integraciones de negocio |

No hay constructor visual ni se planifica en este contrato. Los bloques y el orden de itinerarios, galerías o secciones son **datos semánticos**: no fijan posiciones, columnas, estilos ni layout.

## Rutas del contrato

Siete rutas y ocho operaciones, todas de solo lectura, con `no-store` y `noindex`:

| Ruta | Operaciones |
| --- | --- |
| `/public/v1/content` | `GET` |
| `/public/v1/listing` | `GET` |
| `/public/v1/settings` | `GET` |
| `/public/v1/term` | `GET` |
| `/public/v1/image` | `GET`, `HEAD` |
| `/public/v1/records` | `GET` |
| `/public/v1/record` | `GET` |

## Necesidades del consumidor

| Necesidad del consumidor | Fuente editorial | Contrato público candidato | Límite o decisión abierta |
| --- | --- | --- | --- |
| Home y páginas comerciales | `pages.pageKind`, cuerpo, relaciones y bloques `prose`, `selection`, `governed-image`, `hero`, `cta`, `gallery` | `content` → `details.sections` (0–100; `selection` y `gallery` pueden llegar vacías) | El CTA solo enlaza contenido interno publicado; si deja de estar disponible, el bloque se omite. Sin bloques de precios, testimonios, FAQ de página ni formularios. |
| Portada, galería e imagen social | `mediaReferences` con uso `hero` (máx. 1), `gallery`, `social` (máx. 1) | `content.media.{hero,gallery,social}` en los cinco modelos, con `alt` por uso | Retirar un medio referenciado deja la ficha completa en 404 hasta corregirla. PDF permanece privado. |
| TourPage (TER-22) | `tours`: duración, dificultad, itinerario, inclusiones, exclusiones, FAQ, CTA | `details` incluye `cta.label` solo si hay evidencia de verificación registrada | Referencia comercial y evidencia son privadas. Acción del botón, precio, disponibilidad y reserva: ver D3 y D4. |
| DestinationPage (TER-24) | `destinations.parent`, descripción, relaciones | `details.parent`, `breadcrumbs`, `details.children` (hasta 100, `childrenTruncated`) y `listing?model=…&related=<pathname>` para agrupar tours, guías y subdestinos | El orden de hijos es por ruta; no hay orden editorial. |
| CategoryPage (TER-24) | `categories`/`tags`: padre, descripción, orden, imagen, intención SEO | `term?model&slug` (descripción, imagen, intención, ancestros, hijos ordenados); `listing` de términos con `parent`; `listing?category=` para su contenido | El término no tiene ruta propia ni autoriza indexación: ver D2. |
| ArticlePage | autor, tema, fuentes, fechas, cuerpo, relaciones | `content` y `listing` | Las URL de fuentes con credenciales se rechazan. El renderizado Lexical y el diseño pertenecen a `apps/web`. |
| Navegación, footer, marca por mercado (TER-26/40) | `site-settings`: nombre, tagline, logotipo, contacto, SEO, menús con un nivel de submenú | `settings`: `locale`, `market`, `logo`, menús con `children`, contacto y SEO publicados | El CMS entrega datos de marca (logotipo y textos), no controles de diseño. Favicon, redes sociales y selector entre sitios no están modelados: ver D5 y D6. Un padre no disponible oculta su submenú. |
| Experiencias | `experiences.activityIdentity`, relaciones, medios | `content`, `listing`, `related` | Sin plantilla web documentada. |
| Registros declarativos (TER-42) | `declarative-definitions` (versiones expuestas) y `declarative-entries` publicadas | `records`, `record`: `fields` tipados como unión por `type` | Solo datos marcados públicos, sin ruta ni plantilla. Sin consumidor web adoptado; identificador secuencial (D9). |
| Imágenes | Medios gobernados publicados, con licencia y sin retirada | URL relativas `/public/v1/image?...` para bloques, medios editoriales, logotipo y términos; variantes `original`, `card`, `hero` | `no-store`: no usar `next/image` ni CDN hasta tener invalidación probada. Las URL cambian al republicar. |
| SEO editorial | `seo` de contenido y de ajustes | `content.seo`, `settings.seo`, `term.indexIntent` | Datos editoriales. Canonical, hreflang, sitemap, robots y datos estructurados no están aprobados: ver D6. |
| Cliente Next (TER-27) | `packages/contracts` | OpenAPI 3.1, cliente generado con validación en ejecución, normalización de rutas y errores tipados | No importar `apps/cms/src/**` ni acceder a PostgreSQL. |
| Formulario de consultas (TER-28/32) | Servicio propio en `apps/api` | [Propuesta separada](../../packages/contracts/inquiry-v1.openapi.json), fuera de `/public/v1`. `202` significa capturado, no entregado | **Captura deshabilitada**. No conectar el formulario real hasta resolver D3 y D8 (ADR-005). |

### Interno del CMS, no es contrato para el frontend

El [diagnóstico de borradores](DRAFT_DIAGNOSTICS.md) (`GET /api/editorial/draft-diagnostics`) exige sesión editorial con membresía del sitio, devuelve solo hallazgos de campos, referencias y medios de una versión guardada y no renderiza contenido. `apps/web` no debe consumirlo. Lo mismo aplica a las demás rutas del panel (`/api/*`, `/assets/*`).

## Decisiones comerciales, legales y de SEO pendientes

Se conserva la numeración D1–D7 usada en otros documentos; D8 en adelante son nuevas en la lista.

| # | Decisión | Quién | Mientras tanto |
| --- | --- | --- | --- |
| D2 | Política de URL e indexación de categorías y etiquetas: hub `pages` explícito, ruta propia con claim y aprobación, o URL gestionada por la web | Leonardo, Royer, SEO (TER-16) | Solo datos; sin ruta ni indexación. |
| D3 | Acción comercial del CTA de Tour y destino de Ventas por sitio, con responsable de la entrega | Leonardo, Ventas (TER-32/28) | Solo etiqueta; sin envío. |
| D4 | Si se publica algún precio o disponibilidad y de qué fuente verificada | Leonardo, Operaciones | No se modelan. |
| D5 | Datos de marca adicionales (favicon, redes sociales). El diseño visual no es una opción del CMS | Royer, marca | Solo logotipo y textos. |
| D6 | Dominios, canonical, hreflang, indexación y redirecciones | Leonardo (TER-7), SEO | `noindex`; sin dominios activos. |
| D8 | Consentimiento y base legal, texto de privacidad, datos mínimos, retención y eliminación de consultas y backups | Leonardo y responsable legal | Captura deshabilitada. |

## Decisiones técnicas pendientes

| # | Decisión | Quién | Mientras tanto |
| --- | --- | --- | --- |
| D1 | Aceptar o corregir los DTO y el cliente de este candidato | Royer | Contrato no estable; se puede construir con fixtures. |
| D7 | Estrategia de caché e invalidación de contenido e imágenes | Leonardo, Royer | `no-store`. |
| D9 | Identificador público estable de los registros declarativos (ADR-004) | Leonardo | Clave interna secuencial. |
| D10 | Límite de tasa en el borde antes de exposición pública (el servicio de lectura no lo tiene) | Operación | Sin exposición pública autorizada. |
| D11 | Que el router del CMS reutilice el normalizador de `packages/contracts` en lugar de mantener dos copias | Backend | Una prueba de paridad compara ambas. |
| D12 | Consultas (ADR-005): proveedor y operación de entrega, matriz origen–sitio, exigir orígenes `https:`, gramática única de `siteId`, control de la aprobación previa a activar, proxy confiable, cuotas y roles de base | Leonardo, backend, operación | Captura deshabilitada. |

## Gates para cerrar TER-13

1. Aceptación registrada de D1 por una persona; el CI no la sustituye.
2. Resolver D2 y D3, o aceptar explícitamente entregar sin ellas.
3. Revisión independiente del HEAD final.
4. Rendimiento medido y aceptado: ver [PUBLIC_READ_PERFORMANCE.md](../runbooks/PUBLIC_READ_PERFORMANCE.md).

Fuentes: `apps/cms/src/collections/content/{fields,blocks,fieldGroups}.ts`, `apps/cms/src/collections/SiteSettings.ts`, `apps/cms/src/public/`, `packages/contracts/`, plantillas reservadas de `apps/web/src/templates/` y TER-22/24/26/27 en Linear. La matriz del candidato está en `docs/architecture/CMS_RELEASE_CANDIDATE_STATUS.md`.
