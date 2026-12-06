
# Lectura pública v2 y consumo de mercado (TER-13 / TER-27)

El contrato 2.2.0 del ADR-007 agrega cuatro operaciones a la superficie pública. Swagger protegido muestra OpenAPI v1 y v2 en el selector. El cliente `PublicV2Client` se genera a partir de las operaciones v2 y valida los DTO en ejecución, incluida su correspondencia con el sitio y la ruta solicitados.

El cierre de TER-13 depende de la unidad D. Antes de M3 debe verificarse la proyección v1 de las páginas migradas que exige el ADR-007 §2.8.

| GET | Parámetros | Respuesta 200 |
| --- | --- | --- |
| `/public/v2/route` | `siteId`, `path` | `kind: 'page'` con título, resumen, SEO, migas y composición efectiva. `kind: 'category'` añade `listing.category` con su ruta canónica. `/` se resuelve como portada. |
| `/public/v2/categories` | `siteId` | `categories` anidadas con título, ruta canónica e hijos. Hasta cuatro niveles. Las categorías publicadas vacías también aparecen. |
| `/public/v2/listing` | `siteId`, `category` (ruta de la categoría), `limit` (1 a 25, por defecto 10), `cursor` opcional | `items` con título, resumen, ruta, SEO e imagen gobernada de la primera instancia visible con imagen, o `null`. Orden ascendente por ruta canónica con colación `C`. `hasMore` y `nextCursor` indican cómo continuar. |
| `/public/v2/components` | Sin parámetros | Catálogo global de tipos y versiones admitidas de `components-v1.ts`. No requiere sitio ni conexión a PostgreSQL. |

Las tres lecturas de sitio aceptan únicamente sitios activos en `PUBLIC_READ_SITE_IDS`. Sitio desautorizado, ruta ausente o categoría sin publicación pública responden `404`. Una lista sin páginas devuelve `200` con `items: []`. Parametrización inválida, parámetros repetidos y cursores alterados responden `400`. Una allowlist vacía, un plazo agotado o evidencia inconsistente producen `503`. Las respuestas incluyen `private, no-store, max-age=0` y `noindex, nofollow`.

El árbol se deriva de los nombres y padres de las revisiones aprobadas. Si se retira un ancestro, sus descendientes quedan fuera del árbol público hasta que exista una cadena publicada. El máximo total es 1 000 categorías y se devuelve `503` si se supera. Una página con titularidad publicada tiene precedencia sobre una categoría en la misma ruta. La categoría sin página propia usa su título y descripción aprobados y muestra el listado. El contrato permite heredar la composición y el SEO de una publicación del perfil `category-landing` cuando el flujo editorial de esa unidad lo habilite.

El listado comprueba el vínculo primario o secundario en la revisión aprobada además del índice de relaciones. Pide una tarjeta pública adicional antes de anunciar que hay más. El cursor firmado queda ligado al sitio, la categoría y la última ruta devuelta. Cada página del listado tiene su propio snapshot. Cambios entre solicitudes pueden incorporar, retirar o mover resultados. Una rotación de `PAYLOAD_SECRET` invalida los cursores emitidos y permite continuar desde la primera página. Las imágenes pasan por el replay de autorización de `/public/v1/image`.

## Lectura y frontend

Cada petición de contenido usa una transacción `REPEATABLE READ`, con un presupuesto total de 8 s incluidos los reintentos por `40001`. El timeout de sentencia es de hasta 4 s y se reduce con el tiempo restante. El listado usa lotes de hasta 32 revisiones y memoria de solicitud acotada por el lote, el margen de búsqueda de una tarjeta adicional y la caché del snapshot compartida. La portada y las rutas dinámicas usan `no-store`, con reutilización entre metadata y vista solo dentro del render del mismo request. Por cada lengua ofrecida, el documento de mercado consulta su portada publicada. Una categoría pide el listado después de resolver su ruta. El CMS mantiene la autoridad sobre orden, medios y componentes visibles, y Next.js comparte el mismo registro de componentes en las vistas de mercado y QA.

Se evaluó proyectar cada tarjeta mediante una lectura integral por ruta. Ese enfoque repetía el trabajo de resolver migas, enlaces y cuerpo aunque la vista solo requiere los campos de tarjeta. La proyección por lote conserva la comprobación de versión, huella y medios y reduce las idas a PostgreSQL. La retirada se aplica a las solicitudes que abren su snapshot después del commit.

## Medición local

PostgreSQL 17.12, Node 24.22.1 y Next.js 16.3.3 en Windows. Fixture con tres sitios, sus portadas, dos niveles de categorías y 38 páginas públicas en el listado medido tras retirar una imagen requerida. Doce muestras por caso después de un calentamiento. La prueba del CMS llama los handlers reales, cuenta operaciones PostgreSQL del rol de aplicación, incluidas las transacciones, y mide hasta terminar de validar el JSON. La memoria es el máximo aumento observado de heap en las muestras, sensible a la recolección de basura. El build se ejecutó en paralelo con esta medición.

| Caso CMS | Lecturas | Sentencias SQL | p50 / p95 | Aumento de heap observado |
| --- | ---: | ---: | ---: | ---: |
| Portada | 1 | 6 | 43 / 49 ms | 36,4 MiB |
| Página con dos ancestros de categoría | 1 | 11 | 228 / 301 ms | 43,8 MiB |
| Categoría y su listado | 2 | 19 | 101 / 491 ms | 11,1 MiB |
| Árbol | 1 | 7 | 30 / 41 ms | 5,7 MiB |
| Listado de 25 | 1 | 10 | 63 / 77 ms | 44,0 MiB |

La prueba confirmó aislamiento `REPEATABLE READ` y timeout de sentencia de 4 s. Una lectura deliberadamente bloqueada respondió `503` en 8 005 ms, y la petición siguiente respondió `200`.

La medición HTTP ejecutó ambos builds en local. Contó las lecturas de datos iniciadas por Next.js hasta terminar la respuesta HTML, incluidas las portadas del selector y la consulta de ajustes. Las cargas de imágenes del navegador quedan fuera.

| Vista web | Lecturas HTTP al CMS | p50 / p95 |
| --- | ---: | ---: |
| Portada | 4 | 90 / 148 ms |
| Página | 5 | 110 / 130 ms |
| Categoría | 6 | 136 / 169 ms |

## Reproducción local

1. Inicializar PostgreSQL 17 en una base `illapa_disposable_<32hex>` de loopback, aplicar `infrastructure/database/roles.sql`, migrar con `illapa_owner` e instalar la clave de atestación desde ese rol.
2. Con `DATABASE_URL` de `illapa_app`, `CMS_TEST_OWNER_DATABASE_URL` de `illapa_owner` y la configuración atestada local, ejecutar `pnpm --filter @illapa/cms exec payload run test/public-navigation-v2.integration.ts` sobre una base recién migrada. Las páginas sintéticas se publican por el flujo editorial.
3. Para medir en HTTP, construir CMS y web y arrancar el CMS local con el mismo entorno y la allowlist `illapa-en,illapa-es,illapa-pt`. Desde `apps/web`, apuntar `CMS_TEST_REST_URL` al CMS de loopback y ejecutar `node --test tests/market-route.integration.mjs`. La prueba arranca el build web en un puerto efímero y registra las peticiones al CMS.
4. Ejecutar `pnpm openapi:generate`, `pnpm openapi:check` y `pnpm openapi:validate` para contrastar artefactos, regeneración y esquema.
