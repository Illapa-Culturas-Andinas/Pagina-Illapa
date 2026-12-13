# @illapa/cms — Payload central de Illapa

## Candidata vigente del MVP

La candidata es `agent/illapa-cms-restructure`, PR #29; no está fusionada en `main`. El contrato vigente está en [MVP-SPEC](../../docs/content-model/MVP-SPEC.md) y el [manual editorial](../../docs/content-model/EDITORIAL_MANUAL.md). La navegación ofrece Usuarios, Categorías, Páginas, Plantillas y Configuración secundaria. Páginas reúne los perfiles especializados y declarativos; las colecciones comerciales anteriores se conservan para compatibilidad y migración, sin ser el flujo principal.

Los roles se configuran mediante capacidades conocidas por el servidor. El administrador global no necesita membresías editoriales. Solo él crea cuentas; las credenciales las cambia su titular o un administrador global. Las plantillas tienen capacidades globales separadas de los permisos de sitio. La publicación directa requiere autoridad y política explícitas; la supervisada conserva decisiones independientes.

El sitio activo es una cookie del navegador que solo estrecha acceso, no una preferencia de base de datos por usuario. El CMS HTTP exige `illapa_app`; migraciones y trabajos operativos explícitos usan `illapa_owner`. v1 conserva compatibilidad y v2 expone composición efectiva, perfiles públicos y configuración mediante OpenAPI y cliente generado. La aceptación y el CI se verifican sobre el HEAD final, sin inferir aprobación a partir de esta documentación.

Las secciones siguientes conservan contexto histórico de entregas anteriores; donde difieran, prevalecen el contrato vigente y ADR-007/008/009.

TER-13 proyecta el bloque `governed-image` de Pages con título, alt y URLs de variantes WebP. `GET/HEAD /public/v1/image` revalida el snapshot aprobado y el medio vigente en cada solicitud. El PDF continúa privado. Consulte el [contrato público](../../docs/content-model/TER-13-PUBLIC-V1.md) antes de consumirlo.

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL 17. Node 24.22.1 y pnpm 11.28.11.

Registra Users, Media gobernada por sitio, Sites, site-memberships y las colecciones TER-10: Tours, Destinations, Experiences, Articles y Pages. Usa versiones exactas, aprobaciones independientes, rutas configurables y registro SQL transaccional. La Fase A de TER-13 añade [lectura pública de contenido v1](../../docs/content-model/TER-13-PUBLIC-V1.md) para cinco modelos; la integración de bloques y medios permanece bajo revisión. No hay redirecciones activas.

El panel admite administradores vigentes y miembros con roles por sitio. Abra el menú → **Espacio editorial** (`/admin/editorial`) para crear/recuperar borradores, proponer rutas, relacionar contenido, revisar y publicar. Las escrituras nativas permanecen bloqueadas. Un administrador distinto debe conceder cada rol; no hay privilegios editoriales globales implícitos. Pages incluye un [diagnóstico editorial privado](../../docs/content-model/DRAFT_DIAGNOSTICS.md) de la versión guardada: valida campos, referencias y medios sin reproducir la página. Plantillas y presentación se desarrollan en código en `apps/web`; el panel no es un constructor visual.

[Manual editorial, modelos, seguridad y handoff](../../docs/content-model/EDITORIAL_MODELS.md). [Matriz TER-9](../../docs/security/EDITORIAL.md). [PostgreSQL y recuperación](../../docs/runbooks/POSTGRESQL.md). [Docker Desktop local](../../infra/local/cms/README.md).

Sitios draft permiten preparar/revisar; active permite publicar; archived conserva lectura con membresía y congela la edición. Un publicador del sitio puede registrar la retirada de un medio publicado por motivos de derechos. Publicar no verifica dominios ni activa indexación o redirecciones. No se habilitan campos editoriales localizados. Consulte el [manual de medios](../../docs/content-model/MEDIA.md) para cargas, revisión independiente y entrega privada. Las portadas de los mercados `illapa-en`, `illapa-es` e `illapa-pt` se leen en la raíz editorial `/` de cada sitio con `GET /public/v1/content?siteId=illapa-en&pathname=%2F`; el proceso del CMS debe listar esos sitios en `PUBLIC_READ_SITE_IDS`. No existe un endpoint de portada aparte.

Configuración local desde `.env.example`; `push: false` exige preflight y migraciones versionadas. No use down/reset sobre bases persistentes. Los down requieren identidad desechable ligada al OID/caducidad de TER-8.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm --filter @illapa/cms db:preflight
pnpm --filter @illapa/cms migrate
```

Las pruebas de integración requieren bases desechables vacías y servidor REST real. `test:integration` conserva TER-8; `test:editorial` usa su config y base fixture TER-9. `test:content` requiere la base `illapa_ter10_test` y un directorio privado vacío y exclusivo, con el mismo `ILLAPA_MEDIA_DIR` en el servidor y la suite; después, `test:panel` recorre el panel en Chromium (`pnpm --filter @illapa/cms exec playwright install chromium`). CI ejecuta las tres integraciones y conserva capturas del panel durante siete días. No ejecute estas suites sobre datos reales.

## Administración de cuentas y permisos por sitio

1. En **Usuarios → Todos los usuarios** se buscan cuentas por correo. Solo un administrador global puede crear cuentas. El desbloqueo se realiza en la ficha de la cuenta y la recuperación se solicita desde el inicio de sesión mediante el correo registrado.
2. En **Roles y permisos** se elige un ámbito y se seleccionan capacidades del catálogo. Cambiar un rol modifica las capacidades de todas sus asignaciones.
3. En **Accesos por sitio** se vinculan cuenta, sitio y rol. Se puede guardar un rol distinto en una membresía existente o eliminarla para revocar el acceso. Una cuenta puede tener roles distintos en varios sitios. El administrador global puede trabajar en los sitios sin asignarse membresías.
4. En **Permisos globales** se asignan roles globales a otras cuentas. Administrar, revisar y publicar plantillas requieren capacidades independientes. Para cambiar una concesión se revoca y se crea otra. La siguiente petición comprueba la autoridad vigente de cualquier sesión abierta.
5. **Consultar permisos** muestra capacidades efectivas y el origen de cada una. **Auditoría de accesos** muestra el historial paginado de cuentas, roles y asignaciones, y los cambios de la URL del frontend de cada sitio (HU-00 y HU-01: actor, fecha, sitio, URL y ruta base anteriores y nuevas). Ambas vistas requieren el permiso global de auditoría. Desde el detalle de una cuenta se puede abrir el historial y acceder a las asignaciones según autorización.

## Candidato CMS (rama de integracion, sin despliegue)

El arbol de `agent/illapa-cms-release-candidate` reune los PR Draft #10-25; `main` sigue separado. El panel `/admin/editorial` obtiene modelos, campos, relaciones y bloques de la configuracion confiable de Payload. Las escrituras pasan por `POST /api/{collection}/editorial`, con membresia vigente y revision exacta. `travel-resources` existe solo en `test/editorial.config.ts` y requiere la base desechable `illapa_editorial_test`; no es una coleccion comercial.

- Desarrollador: registre `editorialCollection({ slug, fields, workspace: { label } })` en la configuracion del servidor. Use funciones de campos/bloques de `src/collections/content/`; genere tipos y una migracion incremental para cualquier cambio persistido. Para lectura anonima, registre y pruebe por separado una proyeccion cerrada. Consulte `src/collections/editorial/EXTENSIONS.md` y `../../docs/content-model/TER-13-PUBLIC-V1.md`.
- Redactor: seleccione sitio en **Espacio editorial**, elija modelo, complete campos, guarde borrador y envie a revision. Para categorias/etiquetas, use slug normalizado, jerarquia del mismo sitio, imagen aprobada e intencion de indexacion. No use una categoria para duplicar un destino o una experiencia.
- Revisor: abra la version exacta en el mismo sitio y apruebe o rechace; el autor no puede autoaprobar. Publicador: publique la version aprobada en sitio activo. Cambios posteriores crean otra revision y conservan la publicacion previa hasta nueva aprobacion.
- Administrador: gestione Users y Site Memberships en las colecciones nativas del panel. Conceda roles por sitio, revoque la fila exacta y revise el historial. Un administrador global no recibe permisos editoriales implicitos.
- Frontend: consuma solo las lecturas de `/public/v1` (`content`, `listing`, `settings`, `term`, `image`, `records`, `record`) mediante los contratos versionados de `../../packages/contracts/` (ver [OpenAPI y cliente](../../docs/content-model/TER-13-OPENAPI.md)). Las respuestas usan allowlist `PUBLIC_READ_SITE_IDS`, `no-store` y `noindex`; dominios, canonical, indexacion y adaptador de Royer requieren decisiones aparte.
- Operacion: aplique `db:preflight` y `migrate` solo con backup coherente de PostgreSQL y volumen privado. Ejecute `taxonomy:adoption:preflight` y trate sus disposiciones por estado del sitio. Los ensayos destructivos y restore solo se permiten en clones marcados por OID; consulte `../../docs/runbooks/POSTGRESQL.md`.

Para reproducir el CI de contenido en una base **desechable**: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test`; luego `migrate`, un servidor CMS real, `test:content`, `payload run test/site-settings.integration.ts` y `test:panel`, en ese orden. El fixture de `travel-resources` requiere `test/setup-editorial.ts`, un build con `test/editorial.config.ts` y su propio servidor. Nunca use estas suites en una base persistente.
