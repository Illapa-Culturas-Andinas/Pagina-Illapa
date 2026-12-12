# SCOPE: HU-01 · Ver la página publicada desde el CMS

Requerimiento: **RF-04**. Depende de HU-00 (URL del frontend por sitio).

## Qué y por qué
El editor abre la página publicada, renderizada por el frontend del sitio, desde el listado y junto al formulario, para saber qué va a modificar.

## Módulos involucrados
1. `packages/contracts` — función pura que compone la ruta pública.
2. `apps/web` · `sites/market-path.ts` — pasa a usar esa función.
3. `apps/cms` · migración, `operations/frontendIdentity.ts`, `collections/sites/frontendUrl.ts`.
4. `apps/cms` · `editorial/listing.ts`, `editorial/workspace.ts`.
5. `apps/cms` · `admin/editorial` — `PageListing.tsx`, panel nuevo, editor por secciones.
6. `apps/cms` · auditoría (`authorityRead.ts`, `AccessAuditView.tsx`).

## NO incluye
- Vista previa de borrador, tokens o `/preview` (HU-04).
- Cabeceras CSP o `frame-ancestors` (llegan con HU-04 y RF-21).
- Supervisión de la web o recomprobación periódica.
- Cambios en filtros o columnas del listado: ya muestra a la vez el estado de trabajo y el publicado.

## Decisiones y supuestos
- **Ruta base guardada al verificar**, en una columna nueva `sites.frontend_base_path` (`/`, `/es/`, `/pt/`). La comprobación de HU-00 ya lee la identidad; consultarla en cada listado añadiría una petición saliente por carga y dejaría «Ver» inservible justo cuando la web falla. Queda auditada en el mismo evento que la URL, no es editable y se vacía junto con la URL.
- **Sitios registrados antes de este cambio:** tienen URL sin ruta base. El guard trata «ruta base nula» como cambio y vuelve a verificar al guardar la misma URL. Hasta entonces «Ver» sale deshabilitado con ese motivo.
- **El servidor calcula la URL completa** (`publishedUrl` por fila del listado y en el recurso del editor). El cliente no replica reglas.
- **Regla única de composición** en contratos (ruta base + ruta de la página, y segmentos reservados), usada por web y CMS.
- **«Ver»:** panel dentro del CMS con `<dialog>` modal, que siempre incluye «Abrir en pestaña nueva» (`target="_blank" rel="noopener noreferrer"`). Un marco no permite detectar si la web lo bloquea, así que el enlace es la alternativa permanente.
- **Junto al formulario:** en el editor por secciones, columna lateral plegable en pantallas anchas y bloque plegable debajo en estrechas. Solo aparece si hay versión publicada.
- **Sin URL, sin ruta base o sin publicación:** botón deshabilitado con el motivo visible (`aria-describedby`).
- **Marco aislado:** el iframe lleva `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`, sin `allow-top-navigation`: un enlace `target="_top"` de la página publicada no saca al editor del CMS.
  - Sin `allow-popups-to-escape-sandbox`: una pestaña abierta desde el marco hereda el mismo sandbox.
  - Sin `allow-modals` ni `allow-downloads`: `alert`, `confirm`, `print` y las descargas no hacen nada dentro del marco.
  - `allow-scripts` junto a `allow-same-origin` solo aísla si la web y el CMS están en orígenes distintos; en el mismo origen la página podría retirar el sandbox de su propio marco.
  - Por todo ello «Abrir en pestaña nueva», sin sandbox, está siempre presente junto al marco.

## Límites conocidos
- **Ruta de un sitio hermano aún sin registrar.** «Ver» no abre una ruta que cuelga de la ruta base de otro sitio de la misma web, pero solo conoce los hermanos que ya tienen su web registrada en el CMS. Ejemplo: EN comprobado en `/`, la web también sirve ES en `/es/` pero ES sigue sin URL en el CMS; una página de EN publicada en `/es/x/` recibe la URL `/es/x/`, que la web sirve como ES (otra página pública o un 404). No hay salto de origen: es la misma web ya comprobada, y la página de EN tampoco es alcanzable en la web en esa ruta. Desaparece al registrar la web de ES. No se guardan las rutas base de todos los sitios de la identidad: exigiría otra columna auditada (migración, función de auditoría, ensayo down/up) que quedaría igual de desfasada cuando la web añade un sitio, el mismo límite ya aceptado para la ruta base (se actualiza al volver a guardar la ficha). Lo fija `test/published-url.test.mjs`.

## Terminada cuando
- «Ver» abre la página publicada correcta en EN (`/`), ES (`/es/`) y PT (`/pt/`).
- El editor muestra la página publicada junto al formulario.
- El botón sale deshabilitado y explicado en un sitio sin URL.
- Con la web caída, el CMS sigue funcionando y el enlace sigue disponible.
- Pasan lint, typecheck, build, pruebas unitarias, integración y panel; migración probada en ambos sentidos.
