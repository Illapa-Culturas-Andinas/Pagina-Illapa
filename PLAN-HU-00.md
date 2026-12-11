# PLAN: HU-00 · Registrar la web de un sitio

Alcance: `SCOPE-HU-00.md` (RF-03, RF-03b). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **Contrato** · `packages/contracts/frontend-identity-v1.ts` — Tipo y validador estricto:
   `{ kind: 'illapa-frontend', version: 1, sites: [{ siteId: 'illapa-es', basePath: '/es/' }] }`.
2. **Frontend** · `apps/web/src/app/api/identity/route.ts` — `GET /api/identity/` público, `no-store`, generado desde `sitesById` (`id` y `legacyPrefix`). `api` ya es un segmento reservado: no choca con páginas del CMS.
3. **Comprobación** · `apps/cms/src/operations/frontendIdentity.ts` — Entrada: URL y `siteId`. Normaliza al origen, aplica las reglas `http`/`https` y consulta la identidad (5 s, tamaño limitado, `redirect: 'error'`). Salida: origen normalizado o un motivo: no responde, no es un frontend de Illapa, no sirve este sitio. `ILLAPA_LOCAL_FRONTEND_HOST` reemplaza el host solo en direcciones locales y solo para esta consulta.
4. **Base de datos** · migración `20261210_010000_site_frontend_url` con su snapshot — Columna `sites.frontend_url` opcional y trigger `AFTER` que, solo si la URL cambia, exige actor atestiguado a la conexión del CMS e inserta en `authorization_events`: `{ id, site_id, site_key, frontend_url }` antes y después.
5. **Ficha del sitio** · `collections/Sites.ts` — Campo `frontendUrl` («URL del frontend»). `beforeOperation` verifica permiso y web; `beforeChange` solo acepta la URL ya verificada en esa misma petición y atestigua al actor. Regenerar `payload-types.ts`.
6. **Auditoría y entorno** · `admin/users/authorityRead.ts`, `AccessAuditView.tsx` — Mostrar «web del sitio», URL anterior y nueva. `infra/local/cms/compose.yaml`, `.env.example` y documentación: variable y `host.docker.internal`.

## Punto de entrada
`packages/contracts/frontend-identity-v1.ts`: lo consumen el frontend y el CMS, y fija la forma de la respuesta antes de tocar la base de datos.

## Riesgos
- **Bloqueo general:** el control de acceso de Payload retiene la fila `illapa_authority_guard` hasta el final de la transacción. Si la web se consulta después, una web lenta detiene hasta 5 s las demás escrituras con autoridad. Por eso se consulta en `beforeOperation`, con una lectura de permiso independiente, y se revalida después.
- **Pantalla de auditoría:** convierte `site_id` a entero. Si el evento guardara la fila de `sites` tal cual (`site_id = 'illapa-es'`), la vista fallaría entera; por eso el evento usa el id numérico.
- **Redirección:** el frontend usa `trailingSlash: true`. Sin la barra final, `/api/identity` responde 308 y toda comprobación fallaría.
- **Edición masiva o Local API:** podrían saltarse la comprobación. Sin verificación previa en la misma petición, el cambio de URL se rechaza.

## Verificación prevista
- **Camino feliz:** con CMS y web en marcha, guardar `http://localhost:3000` en EN, ES y PT desde la ficha y ver los tres cambios en la auditoría con actor, URL anterior y nueva.
- **Contrato y frontend:** la respuesta pasa el validador y lista los tres sitios; se rechazan versión, tipo o campos desconocidos.
- **Comprobación:** web caída, lenta, con redirección, respuesta ajena o excesiva, `siteId` distinto, `http` con dominio y URL con ruta o credenciales.
- **Ficha:** sin `sites.manage` no se guarda ni se consulta la web; con la web caída se puede editar el nombre y vaciar la URL.
- **Base de datos:** `illapa_app` no puede cambiar la URL sin actor atestiguado ni alterar el evento; migración up/down/up en una base desechable.
- **Cierre:** lint, typecheck, build, pruebas unitarias, integración y panel. Requiere Docker Desktop en marcha.

## Correcciones tras la revisión contra el código (11/12/2026)
Prevalecen sobre lo anterior si hay contradicción.

- **Entorno:** el equipo tiene Node 24.18.1 y `engineStrict` bloquea `pnpm`. Ejecutar todo con `mise exec node@24.22.1 -- pnpm …`.
- **Permiso sin bloqueo (riesgo «Bloqueo general»):** Payload abre la transacción antes de `beforeOperation`, y con `req.transactionID` la lectura de autoridad bloquea `illapa_authority_guard`. El permiso, el `siteId` y la URL guardada se leen con una petición sin transacción (camino `readUnderGuard` de `access/permissions.ts`). Una prueba demuestra que la fila guard no queda bloqueada durante la consulta a la web.
- **«La URL cambia»:** se compara el origen normalizado con el guardado. Sin `frontendUrl` en los datos, o con el mismo valor, los hooks no hacen nada y no se consulta la web. Vaciar no consulta. `create` con URL se verifica igual y el trigger cubre `INSERT`. La edición masiva (sin `id`) que cambie la URL se rechaza. El vínculo entre hooks es un `WeakMap` por `req` con `{ siteId, origen }`.
- **Hooks existentes:** `test/sites.test.mjs` usa `Sites.hooks.beforeChange[0]`; el hook nuevo va después. `attestActivation` deja `illapa.actor` vacío sin usuario: el actor se atestigua después.
- **Atestiguación:** patrón de `collections/EditorialPolicies.ts` (`lockAuthority` → `currentActor` → `attestAuthorityActor`). En SQL, `illapa_authorization_actor()` devuelve NULL sin actor: el trigger lanza `42501` él mismo y exime al propietario con `pg_has_role(session_user, relowner, 'MEMBER')`, como `20261205_110200_ter45_user_authority.ts`.
- **Migración:** se genera con `payload migrate:create` (snapshot `.json` e `index.ts`; CI hace `git diff --exit-code` tras regenerar) y el SQL del trigger se añade a mano: `SECURITY DEFINER`, termina con `SELECT illapa_apply_privileges()` y el `down` usa `assertDisposableDown(db)`. Ensayo down/up según `.github/scripts/authority-down-up.sh`.
- **Mensajes de rechazo:** `APIError(…, 400)` o `ValidationError`, en español; no `throw new Error`.
- **Auditoría:** el evento usa `entity = 'sites'`; añadir su etiqueta en `AccessAuditView.tsx` y las columnas de URL anterior y nueva. Ningún seed ni provisión fija la URL (`infra/local/cms/verify-clean.sql` falla con eventos que no sean de `users`).
- **Pruebas del endpoint de identidad:** `registry.ts` importa sin extensión y `node --test` no lo resuelve. La lógica que arma la respuesta vive en una función pura probada con datos inyectados; la ruta se comprueba en integración o con el servidor en marcha.
- **Direcciones:** se rechazan las IP literales que no sean de bucle local. `ILLAPA_LOCAL_FRONTEND_HOST` sustituye solo el host y conserva el puerto. El archivo de entorno es `infra/local/cms/example.env`; en Compose, `extra_hosts: host.docker.internal:host-gateway`.
