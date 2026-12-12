# SCOPE: HU-04 · Vista previa del borrador

Requerimientos: **RF-12, RF-13, RF-14**. Depende de HU-00 y HU-01 (URL y ruta base del sitio).

## Qué y por qué
El editor ve la última versión guardada del borrador renderizada por la web real, en panel o pestaña, antes de publicar.

## Módulos involucrados
1. `packages/contracts` — `preview-v1.ts` (nuevo) y segmento reservado `preview`.
2. `apps/cms` · `editorial/preview/` (nuevo: token y endpoints), registrados en `payload.config.ts`.
3. `apps/cms` · `public/v1.ts`, `public/media.ts`, `public/preview.ts` (nuevo) — proyección del borrador.
4. `apps/web` · `app/preview/[siteId]/`, `adapters/preview-page.ts`, `proxy.ts` (nuevo), `components/layout/market-route.tsx`.
5. `apps/cms` · `admin/editorial/PublishedPage.tsx`, `admin/EditorialWorkspace.tsx`.
6. `.github/workflows/ci.yml` y scripts de CI — ejecución de las pruebas nuevas.

## NO incluye
- Cambios sin guardar ni edición en vivo: se muestra lo último guardado.
- Plantillas o componentes en borrador: se usa la última publicación de la plantilla, igual que al publicar.
- Listados de categoría, colecciones antiguas o versiones históricas.
- `draftMode` de Next, cookies en la web y tokens de un solo uso.
- Redacción de logs del alojamiento (requisito de RF-21).

## Decisiones y supuestos
- **Amenaza cubierta:** tercero sin sesión, buscador, caché, otra web que enmarque la vista, y fuga por `Referer` o historial. Un token de página filtrado da lectura de un borrador durante 5 minutos como máximo; uno de imagen, de esa imagen durante 15.
- **Token:** `v1.<payload>.<HMAC-SHA256>` con `payload.config.secret` y etiqueta de dominio `illapa/preview/v1`, mismo patrón que el cursor firmado de `public/listing-v2.ts`; nunca la clave de atestación. Firma `siteId`, `documentId`, `actorId` y `exp`. No fija versión: sirve la última guardada. No es de un solo uso (exigiría estado y rompería recargas).
- **Emisión por carga:** `GET /api/editorial/preview-link?siteId&id&v` en el CMS, con sesión, `pages.read` y sitio activo (plantilla: `editorial/draftDiagnostics.ts`). Responde 303 a `<frontend_url>/preview/<siteId>/?token=…`. El iframe y el enlace de pestaña nueva apuntan a esta URL del CMS: cada carga acuña su token, nada caduca con el panel abierto y el token no vive en el DOM del CMS.
- **Validación servidor a servidor:** la web reenvía el token en la cabecera `X-Illapa-Preview-Token` a `GET /api/editorial/preview-page` y no conoce el secreto. El CMS comprueba firma y caducidad, y vuelve a exigir que el actor conserve `pages.read` y que el sitio no esté archivado. Cualquier fallo devuelve un 404 uniforme.
- **Sin `draftMode` ni cookies.** La web ya es dinámica y `no-store`; la cookie de `draftMode` de Next 16.3.3 es `SameSite=None` sin `Partitioned`, global al origen y compartida entre puertos de `localhost`, así que falla o se filtra dentro de un iframe de otro origen. RF-13 la nombra; se sustituye por el token por carga.
- **Higiene del token:** `Referrer-Policy: no-referrer`, iframe con `referrerPolicy="no-referrer"` y `sandbox` como en HU-01, y un componente cliente que lo quita de la barra con `history.replaceState`. Recargar esa pestaña muestra «La vista previa caducó; ábrala desde el CMS».
- **Contrato:** sobre `{ kind, version, draft: { documentId, versionId, state }, unpublishedMedia, page: PublicPageV2 }`. Es la misma DTO v2, así que el render es el real. Queda fuera de `public-v2.openapi.json` y de `app/public/`.
- **Ruta de imagen propia.** `/public/v1/image` autoriza reproduciendo la proyección publicada y comparando una URL cuya generación deriva de `version_id` y `content_hash` (`public/image.ts`): con una versión en borrador todas las imágenes darían 404, no solo las no publicadas. La proyección de vista previa emite URLs a `GET /api/editorial/preview-image?t=…`, firmadas por medio, variante y caducidad, y `resolveCmsAssetUrl` de la web admite esa ruta.
- **Medios sin publicar:** se sirven los medios no retirados del mismo sitio que referencia el borrador, en cualquier estado, y la web avisa de «N medios sin publicar». Un medio retirado o ajeno hace la vista «no disponible» (409).
- **Web:** `/preview/[siteId]/` con el mismo documento y la misma vista que la ruta pública. Cabeceras desde `apps/web/src/proxy.ts` en tiempo de ejecución (`headers()` de `next.config.ts` se fija al compilar): `X-Robots-Tag: noindex`, `Cache-Control: no-store`, `Content-Security-Policy: frame-ancestors <origen del CMS>`. El origen sale de `CMS_BASE_URL`, con `CMS_ADMIN_ORIGINS` opcional (`localhost` frente a `127.0.0.1`).
- **`preview` reservado** solo en la regla de rutas del frontend (`frontend-identity-v1.ts`), igual que `qa` y `public`: «Ver» nunca apunta ahí y la ruta estática de la web gana a cualquier página. No se toca el router del CMS ni el `CHECK` de `route_claims`: sus listas forman parte del contrato público v1, que está congelado, y exigirían una migración.
- **Panel:** un solo panel con conmutador «Borrador / Publicada» (reutiliza el de HU-01). Abre en «Borrador» si el estado no es publicado. Con cambios sin guardar avisa de que muestra lo último guardado.
- **Quién la ve:** quien tiene `pages.read` en el sitio (también revisores).

## Requiere confirmación del dueño
- **No usar `draftMode`** pese al texto de RF-13. Recomendación: token por carga sin cookies; cumple «token firmado y con caducidad, `noindex`, sin caché y `frame-ancestors`».
- **Medios sin publicar visibles en la vista previa** con aviso. Alternativa: hueco con aviso. Recomendación: mostrarlos; es lo que el editor necesita comprobar.

## Terminada cuando
- «Vista previa» muestra el borrador guardado, con imágenes, en EN, ES y PT, y la ruta pública sigue sirviendo lo publicado.
- Al guardar, el panel se recarga; con cambios sin guardar avisa.
- Sin token, o con token caducado, alterado o de otro sitio, responde 404; un usuario sin `pages.read` no obtiene enlace.
- La respuesta lleva `noindex`, `no-store` y `frame-ancestors` del CMS.
- Pasan lint, typecheck, build, pruebas unitarias, integración y panel. No hay migración.
