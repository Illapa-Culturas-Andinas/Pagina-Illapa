# PLAN: HU-04 · Vista previa del borrador

Alcance: `SCOPE-HU-04.md` (RF-12, RF-13, RF-14). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **CI** · Comprobado en `18e56ed`: `test:site-frontend` corre dentro de `.github/scripts/authority-down-up.sh` (línea 92; `ci.yml:350`) y `editorial-listing.integration.ts` dentro de `.github/scripts/profiles-integration.sh` (línea 34; `ci.yml:678`). No hay paso con su nombre en `ci.yml`: añadir un paso explícito (o un comentario en el job) para que su ejecución no dependa de leer los scripts, y reservar aquí el paso de `test/preview.integration.ts` en `content-integration` y `preview.spec.ts` en la lista del job MVP (`ci.yml:580`, ya con CMS, web y `WEB_QA_URL`).
2. **Contrato** · `packages/contracts/preview-v1.ts`: rutas, cabecera `X-Illapa-Preview-Token`, `isPreviewPageV1` (reutiliza `isPublicPageV2`), `frontendPreviewPath(siteId)`. Añadir `preview` a los segmentos reservados de `frontend-identity-v1.ts`. Se cierra solo.
3. **Token** · `apps/cms/src/editorial/preview/token.ts`, puro y sin Payload: `sign`/`verify` de página e imagen, con reloj inyectable y etiqueta de dominio. Se cierra solo.
4. **Proyección** · extraer de `projectRoute` (`apps/cms/src/public/v1.ts`, ~65-92) un `projectOwner` con modo `published | preview`. `public/preview.ts` resuelve el dueño desde `editorial_resources` ⨝ `editorial_revisions`, verifica la huella y usa `pageV2Variant` (`public/v2.ts`). En modo `preview`, los medios admiten estados no publicados y `image` emite la URL firmada. Es el paso de mayor riesgo.
5. **Endpoints** · `editorial/preview/endpoints.ts` (`preview-link`, `preview-page`, `preview-image`), registrados en `payload.config.ts`. Cabeceras como `draftDiagnostics.ts`; la URL de la web sale de la lectura de sitio de HU-01. Se prueba sin web.
6. **Sin migración.** `preview` se reserva solo en `frontend-identity-v1.ts` (ver SCOPE): el router y el `CHECK` de `route_claims` no cambian.
7. **Web** · `adapters/preview-page.ts`; extraer `MarketPageView` de `components/layout/market-route.tsx`; `app/preview/[siteId]/{layout,page,not-found}.tsx` con `connection()` y `robots` noindex; `proxy.ts` con matcher `/preview/:path*`; admitir la ruta de imagen de vista previa en `resolveCmsAssetUrl` (`adapters/public-page-v2.ts`).
8. **Panel** · `PublishedPage.tsx` pasa a panel con conmutador; marco de borrador con `key={version_id}`; botón «Vista previa» en las acciones de cabecera. Estados: sin URL (motivo de HU-01), página sin guardar (deshabilitado), cambios sin guardar (aviso), web caída (pista y enlace).

Los pasos 1 a 3 son independientes; el 4 y el 5 se cierran sin web; el 7 se prueba con un token emitido a mano; el 8 va al final.

## Punto de entrada
`preview-v1.ts` y `token.ts`: fijan la frontera entre CMS y web antes de tocar `v1.ts`.

## Riesgos
- **Regresión pública al partir `projectRoute`:** las pruebas de contrato público, navegación v2 y presupuesto de consultas deben pasar sin cambios.
- **Sitio en estado `draft`:** la proyección exige `status='active'` en varios joins; el modo `preview` los relaja solo para el dueño.
- **Plantilla sin publicación:** `attachCompositions` lanza 503; mostrar «no disponible, consulte el diagnóstico».
- **Web desplegada sin `/preview`:** el marco muestra un 404; lo cubren la pista y el enlace.
- **Token en la consulta de los logs de la web:** acotado por caducidad y alcance; redactarlos queda para RF-21.
- **Memoria del equipo:** builds y servidores de uno en uno; Playwright con un worker.

## Verificación prevista
- `test/preview-token.test.mjs`: caducidad, manipulación, otro sitio o documento, etiqueta de dominio, token de imagen usado como token de página.
- `test/preview.integration.ts`: sin token 404, token de otro sitio 404, capacidad revocada 404, usuario sin acceso 403 al emitir, borrador distinto de lo publicado, `/public/v2/page` intacto, imagen de borrador 200.
- `apps/web/tests/preview-page.test.mjs` y `architecture.test.mjs`: adaptador, noindex, sin `dangerouslySetInnerHTML`.
- `test/panel/preview.spec.ts`: borrador visible en el marco y no en la ruta pública; cambia al guardar; cabeceras `noindex`, `no-store` y `frame-ancestors`; aviso con cambios sin guardar.
- Segmento reservado en las pruebas de contrato y `market-path`.
