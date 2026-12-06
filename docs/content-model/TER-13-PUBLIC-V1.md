# TER-13 Fase A: lectura pública de contenido v1

> Estado del candidato: `GET /public/v1/content`, `listing`, `settings`, `term`, `records`, `record` y `GET/HEAD /public/v1/image` (contrato 1.2.0) estan implementados en `apps/cms/src/public/` y sujetos a allowlist, no-store y noindex. Los parrafos de Fase A y B siguientes conservan contexto historico; no describen una fusion a `main` ni la aceptacion del contrato por Royer. Consulte [el contrato de catalogo](../../packages/contracts/public-catalog-v1.md) para filtros, paginacion, navegacion y errores vigentes.

## Ampliación del 26/11/2026

La respuesta de contenido incluye `media`; Tours puede incluir `details.cta.label`, Destinations `details.children`, los listados aceptan `related`, existe `GET /public/v1/term`, y los ajustes incluyen `market`, `logo` y submenús. La referencia vigente de parámetros es [TER-13-OPENAPI.md](TER-13-OPENAPI.md) y su artefacto OpenAPI.

## Proyección de imagen gobernada

Pages permite un bloque nativo `governed-image` con `heading` e `image` (relación a una revisión Media). El workflow común exige una imagen publicada del mismo sitio antes de publicar la versión exacta. La lectura anónima sólo acepta los cinco modelos de la lista cerrada, un sitio activo en `PUBLIC_READ_SITE_IDS` y la última versión nativa publicada de la ruta. Cada petición vuelve a consultar `available_media` para todas las referencias Media de ese snapshot, incluidas las del bloque. Una retirada posterior responde 404; una forma de bloque desconocida responde 503. La respuesta del bloque contiene `{ type: "governed-image", heading, image: { title, alt, urls: { original, card, hero } } }` en el idioma principal del sitio, sin ID, revisión ni hash. El DTO es discriminado y validado antes de enviarse. La migración `20261124_090000_public_image_block` agrega las tablas de bloques nativos y versionados de Pages. Los PDF siguen privados.

Las URLs relativas tienen forma `GET /public/v1/image?siteId=ter10-en&pathname=%2Fpage%2F&section=0&variant=card&generation=<32-hex>`; `HEAD` usa el mismo gate. `generation` es un identificador opaco derivado de la versión aprobada y su huella editorial, no del nombre de archivo ni del hash de almacenamiento. Una republicación o reordenamiento produce otra generación; una URL anterior responde 404 en lugar de servir bytes de otro bloque. El índice `section` identifica un bloque del snapshot publicado, no un medio. En cada solicitud, el servidor comprueba la ruta y versión aprobadas con su hash, que el bloque sigue referenciando una imagen del mismo sitio, que el sitio está activo y permitido, que la revisión Media está publicada y sin retirada, y que licencia y evidencia de derechos siguen presentes. Lee solo variantes WebP `original`, `card` o `hero` desde almacenamiento privado con SHA-256 verificado. No reutiliza `/assets` autenticado. Parámetros extra, repetidos o una variante PDF se rechazan; la respuesta no expone rutas de archivos. Tanto éxito como error envían `Cache-Control: private, no-store, max-age=0`, `X-Robots-Tag: noindex, nofollow` y `nosniff`. Una descarga autorizada antes de la retirada puede terminar; las solicitudes posteriores al commit se deniegan. Royer debe cargar estas URLs sin `next/image` ni CDN que guarde copias hasta implementar invalidación extremo a extremo.

Estado: contrato candidato para revisión de Royer. El PR es DRAFT. No implica despliegue, indexación ni autorización de dominios.

`GET /public/v1/content?siteId=ter10-en&pathname=%2Ftours%2Ffixture%2F` acepta exactamente un `siteId` y un `pathname`. El proceso CMS debe configurar `PUBLIC_READ_SITE_IDS` como lista de identificadores de sitio separados por coma, aprobados para este entorno. Sin esa variable, responde 503. `Host`, `X-Forwarded-Host` y dominios candidatos no conceden confianza. Un sitio debe existir y estar `active`.

La ruta se normaliza al contrato TER-10: ASCII, minúsculas, guiones y barra final; la respuesta devuelve esa forma canónica y el cliente generado aplica la misma normalización antes de enviar. No acepta codificación dentro del valor de ruta, dominios, query, fragmentos ni segmentos reservados. La respuesta es JSON con `Cache-Control: private, no-store, max-age=0` y `X-Robots-Tag: noindex, nofollow`; no hay CDN ni TTL. El costo es una lectura PostgreSQL y reconstrucción de DTO por solicitud; reevaluar caché solo con invalidación probada de rutas, sitios y medios.

Respuesta 200: `schemaVersion: 1`, `siteId`, `pathname`, `collection`, `title`, `summary`, `body` (árbol Lexical reducido, texto y enlaces internos con `pathname`), `media` (`hero` y `social` anulables, `gallery`), `seo`, `breadcrumbs`, `contextualLinks`, `related`, `highlights` y `details`. `details` tiene campos de cada tipo: Tours (duración, dificultad, itinerario, inclusiones, exclusiones y preguntas), Destinations (descripción geográfica y padre), Experiences (identidad de actividad), Articles (tema, intención, autor, tipo, fuentes y fechas), Pages (tipo y secciones). Los vínculos apuntan solo a rutas publicadas del mismo sitio. El árbol no contiene HTML, estilos, URL arbitraria ni IDs privados. Enlaces internos sin ruta publicada se convierten en texto sin enlace.

Errores: 400 `INVALID_REQUEST`, 404 `NOT_FOUND` para sitio/ruta no disponibles, 503 `UNAVAILABLE` para configuración ausente, fallo o inconsistencia de snapshot. El cuerpo es `{ "error": { "code": "...", "message": "..." } }`; no incluye datos de excepción. Las respuestas 200 y errores usan `no-store`.

La lectura usa `route_claims.state=published`, el evento de publicacion de esa ruta y la version nativa exacta con hash editorial. Una transaccion PostgreSQL de lectura consistente impide mezclar generaciones. `seo.indexIntent` es dato editorial y no activa canonical, hreflang ni indexacion. El candidato incorpora TER-11, metadata y variantes WebP de imagen gobernada. Los listados y ajustes estan disponibles mediante el contrato de catalogo separado. Royer debe aceptar las formas exactas antes de estabilizar v1.

Fixture sintético de forma mínima (una prueba lo valida contra el esquema OpenAPI y el validador de ejecución):

<!-- contract-example: PublicContentV1 -->
```json
{
  "schemaVersion": 1,
  "siteId": "ter10-en",
  "pathname": "/tours/fixture/",
  "collection": "tours",
  "title": "Development fixture tours",
  "summary": "Not an approved commercial offer",
  "body": { "type": "root", "children": [{ "type": "paragraph", "children": [{ "type": "text", "text": "Original development fixture", "format": 0 }] }] },
  "media": { "hero": null, "social": null, "gallery": [] },
  "seo": { "title": "Development fixture", "description": "Development fixture, not an approved commercial offer", "indexIntent": "noindex" },
  "breadcrumbs": [],
  "contextualLinks": [],
  "related": {},
  "highlights": [],
  "details": { "durationDays": 5, "itinerary": [], "inclusions": [], "exclusions": [], "faq": [] }
}
```

El fixture ilustra el esquema y usa datos de prueba. `apps/cms/test/public-fixtures.ts` contiene fixtures tipados para las cinco colecciones. La prueba de integración en `apps/cms/test/content.integration.ts` valida las cinco colecciones contra REST real y PostgreSQL desechable.

## Contrato y jerarquía de v1

`packages/contracts/public-content-v1.ts` define `PublicContentV1` y `isPublicContentV1` sin importar Payload; `apps/cms/src/public/contract.ts` los reexporta. Los campos opcionales nulos de Payload se omiten del JSON. El servidor valida la respuesta real antes de enviarla; una forma no reconocida produce 503. Next.js debe consumir el contrato versionado de `packages/contracts` (cliente `public-v1.client.ts`), sin importar `apps/cms/src/**`, que accede al runtime privado. Royer debe aceptar la forma exacta antes de estabilizar v1.

Los breadcrumbs de Destinations siguen `parent` en las versiones publicadas del mismo sitio, incluso cuando sus rutas no comparten prefijo. El recorrido detecta ciclos y limita la profundidad. Un padre sin ruta publicada no aparece. Los demás modelos usan ancestros publicados por pathname; no se inventan hubs para segmentos vacíos.

## Costo de lectura de enlaces

La proyección anónima limita a 200 los destinos de enlace publicados por respuesta. El registro de rutas y eventos se consulta en una sola operación SQL acotada; las versiones nativas se leen en lotes por colección y se validan por ID, propietario, ruta y hash. Destinations conserva un recorrido de hasta 20 padres publicados para breadcrumbs. Una respuesta que exceda los límites devuelve 503 sin datos privados. `no-store` permanece vigente: antes de una carga pública se deben medir conexiones, latencia y cardinalidad reales con el contenido aprobado.

## Agregar una proyección pública

1. Para un modelo, registrar su esquema editorial en `apps/cms/src/collections/content/fields.ts`. Para un bloque de Pages, definir sus campos nativos y su admisión al catálogo de Pages en `apps/cms/src/collections/content/blocks.ts`, y agregar la migración de tablas nativas y versionadas en `apps/cms/src/migrations/`.
2. Autorizar explícitamente el modelo o bloque y enumerar los campos de salida en `apps/cms/src/public/projections.ts`. Declarar el tipo y el validador de su forma JSON en `packages/contracts/public-content-v1.ts` y su esquema en `public-v1.openapi.mjs`; regenerar con `pnpm openapi:generate`.
3. Agregar el ejemplo tipado en `apps/cms/test/public-fixtures.ts`, probar el contrato en `apps/cms/test/public-read.test.mjs` y la respuesta real en `apps/cms/test/content.integration.ts`. Royer debe aceptar el DTO exacto antes de estabilizarlo o integrar el adaptador de TER-27.

`travel-resources` sirve de prueba de extensión privada en `apps/cms/test/editorial.config.ts` y `apps/cms/test/editorial.integration.ts`. Publicar su revisión editorial devuelve 404 en v1 aun con el sitio activo y permitido. Habilitarlo públicamente requeriría otro PR que habilite la colección en el registro editorial de rutas y migre el CHECK de colección de `route_claims`, con pruebas de ruta y versión publicada.
