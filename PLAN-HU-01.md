# PLAN: HU-01 · Ver la página publicada desde el CMS

Alcance: `SCOPE-HU-01.md` (RF-04). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **Contrato** · `packages/contracts/frontend-identity-v1.ts` — `frontendPagePath(basePath, pathname)`; devuelve `null` en rutas reservadas. `apps/web/src/sites/market-path.ts` la usa sin cambiar su comportamiento.
2. **Comprobación** · `apps/cms/src/operations/frontendIdentity.ts` — el resultado correcto incluye la ruta base del sitio.
3. **Base de datos** · migración nueva con `payload migrate:create`:
   - Columna `sites.frontend_base_path` anulable, con `CHECK` del patrón del contrato y nula si la URL es nula.
   - `CREATE OR REPLACE` de la función de auditoría de HU-00 para dispararse por cualquiera de las dos columnas e incluir `frontend_base_path` en el evento.
   - `down` con `assertDisposableDown`; termina con `SELECT illapa_apply_privileges()`.
4. **Ficha** · `collections/sites/frontendUrl.ts`, `Sites.ts` — el `WeakMap` lleva la ruta base; el guard la escribe, rechaza el valor enviado por el cliente y vuelve a verificar si falta. Campo de solo lectura. Regenerar `payload-types.ts`.
5. **Lectura** · `editorial/listing.ts` (`publishedUrl` en `PageListRow`), `editorial/workspace.ts` (recurso del editor y motivo de indisponibilidad por sitio).
6. **Interfaz** · `admin/editorial/PublishedPage.tsx` (nuevo), `PageListing.tsx` (columna «Acciones»), `EditorialWorkspace.tsx` (editor por secciones, hoy `editorial-main` sin columna lateral):
   - iframe con `title="Página publicada: …"`, `referrerPolicy="no-referrer"` y `loading="lazy"`.
   - `<dialog>` con foco inicial en el cierre, Esc y retorno del foco a «Ver».
7. **Auditoría** · `admin/users/authorityRead.ts`, `AccessAuditView.tsx` — mostrar la ruta base.

## Punto de entrada
`frontendPagePath` en contratos: fija la URL antes de tocar la base de datos y es lo único que comparten web y CMS.

## Riesgos
- **Despliegue (RF-21):** si el alojamiento añade `X-Frame-Options`, el panel queda en blanco sin error detectable. Lo cubre el enlace permanente; queda como requisito de RF-21.
- **Ruta base desfasada:** si el frontend cambia su ruta base, el CMS no lo sabe hasta volver a guardar. Documentarlo.
- **Web caída:** el iframe muestra el error del navegador. No se hace comprobación previa.
- **`market-path.ts`:** es código en uso; sus pruebas deben pasar sin cambios.
- **Pruebas de panel:** guardar la URL exige la web en marcha; comprobar cómo la levanta `playwright.config` o el job MVP de CI.

## Verificación prevista
- `test/frontend-identity*.test.mjs`: ruta base devuelta y composición de rutas.
- `test/site-frontend-url.integration.ts`: ruta base guardada, reverificación de filas antiguas, evento, up/down/up.
- `test/editorial-listing.integration.ts`: `publishedUrl` con y sin URL, en `/` y `/es/`, sin publicación.
- `test/panel/categories-pages.spec.ts`: «Ver», título del iframe, enlace con `rel`, botón deshabilitado, panel junto al formulario.
- Pruebas de `apps/web` para `marketPath`; lint, typecheck y build.
