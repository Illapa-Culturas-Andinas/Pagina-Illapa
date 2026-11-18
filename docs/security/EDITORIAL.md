# TER-9: autorización y revisión editorial

Base reutilizable para el CMS de Illapa, sobre Payload **3.93.0** y PostgreSQL **17**. No registra Pages, Articles, Tours, Destinations ni Categories. No habilita una API pública de contenido. PR: [#6](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/6); ticket: [TER-9](https://linear.app/terandes/issue/TER-9).

## Membresías y permisos

`site-memberships` guarda una concesión por `(user, site, role)`, con índice único compuesto e índices de usuario/sitio. La relación apunta a Sites y su `siteId` inmutable; el idioma no interviene en la autorización. Un usuario puede tener varios roles y pertenecer a varios sitios. No existe herencia entre sitios ni privilegios editoriales implícitos para administradores globales.

| Operación | Editor del sitio | Revisor del sitio | Publicador del sitio | Administrador global |
| --- | --- | --- | --- | --- |
| Leer contenido del sitio, incluidos borradores | Sí | Sí | Sí | Solo con membresía |
| Crear/editar borrador | Sí | No | No | Solo con rol editor |
| Solicitar revisión/devolver a borrador | Sí | No | No | Solo con rol editor |
| Aprobar/rechazar | No | Sí, si no es autor | No | Solo con rol revisor y separación de autor |
| Publicar versión aprobada | No | No | Sí | Solo con rol publicador |
| Crear/revocar membresías | No | No | No | Sí, de otro usuario |
| Editar una concesión existente | No | No | No | No: revocar y conceder |
| Borrar contenido/restaurar versiones directamente | No | No | No | No |

Combinar editor y revisor no permite aprobar una versión propia. El publicador puede ser autor si otra persona autorizada revisó la versión. Usuarios bloqueados o eliminados carecen de autoridad. El bootstrap CLI, los perfiles propios, las sesiones y la protección del último administrador de TER-8 se conservan.

Solo un administrador global vigente puede conceder/revocar; tampoco puede cambiar sus propias concesiones. Si necesita un rol editorial, otro administrador debe concederlo. Las comprobaciones se repiten bajo bloqueo consultando PostgreSQL; no dependen del rol almacenado en un JWT antiguo. Los cambios de membresía dejan evidencia con actor, usuario afectado, sitio, rol, operación y fecha UTC.

## Transiciones

| Acción | Estado permitido | Resultado | Autoridad |
| --- | --- | --- | --- |
| `create` | Sin documento | `draft` y nueva revisión | Editor |
| `edit` | Cualquier estado existente | `draft` y nueva revisión | Editor |
| `submit` | `draft`, `rejected` | `in-review` | Editor |
| `approve` / `reject` | `in-review` | `approved` / `rejected` | Revisor distinto del autor |
| `return` | `in-review`, `approved`, `rejected` | `draft` | Editor |
| `publish` | `approved` | `published` | Publicador |

Editar sustituye la revisión vigente y retira su autorización anterior. Devolver y volver a enviar la misma revisión exige una decisión nueva: la última transición debe ser `approve`. No se acepta `state`, `_status`, autor, revisor, sitio de destino ni decisiones como campos libres del cliente. Tampoco se permite cambiar el sitio de un documento.

## Identidad y evidencia de versión

El servicio guarda primero mediante la Local API de Payload y consulta el ID nativo generado por `findVersions`, dentro de la misma transacción. `editorial_revisions` registra colección, documento, ID de versión nativo, autor, sitio, huella SHA-256 del contenido normalizado y fecha. La huella incluye los campos editoriales y el sitio, sin metadatos técnicos como `_status`.

`editorial_resources` mantiene la revisión vigente y la máquina de estados; su referencia a revisiones tiene FK compuesta. `editorial_events` registra las transiciones y sus actores/fechas UTC. Las tablas de revisiones y eventos editoriales/de membresía rechazan UPDATE y DELETE mediante triggers. Los IDs históricos de usuarios se conservan incluso si desaparece una cuenta. Las tablas de auditoría no tienen rutas REST de escritura.

La identidad enviada como `expectedVersion` es una precondición optimista, no una aprobación: debe coincidir con el registro del servidor. Aprobar, rechazar y publicar comprueban la versión nativa más reciente y su huella. Una alteración del contenido que conserve el ID también se rechaza.

Publicar comprueba de nuevo al publicador y que el revisor de la última aprobación siga activo y conserve su rol en ese sitio. Publica el contenido extraído del snapshot nativo; no admite contenido del publicador. Payload crea una versión técnica de publicación adicional; el ledger conserva la identidad de la revisión aprobada. La siguiente edición recibe otra identidad. La revocación no retira retroactivamente contenido ya publicado; sí bloquea operaciones posteriores y aprobaciones todavía sin consumir.

Se investigó el código instalado y fijado de Payload 3.93.0: `saveVersion` crea versiones nuevas para estas escrituras sin autosave; autosave/unpublish pueden actualizar una versión existente. Por eso el servicio no ofrece esas operaciones y bloquea las rutas nativas equivalentes. `maxPerDoc: 0` evita la poda automática de evidencia. `readVersions` se deniega a clientes y la restauración directa se rechaza incluso con `overrideAccess: true` en Local API. Las pruebas reales comprueban identidad nativa, conservación del snapshot tras editar y rechazo de contenido manipulado.

## Atomicidad y límites de confianza

Cada comando crea una transacción real del adaptador PostgreSQL con aislamiento READ COMMITTED. Antes de leer autoridad actualiza `illapa_authority_guard`, la misma fila que serializa cambios de Users en TER-8. Membresías también utilizan esa fila, tanto en hooks como en trigger SQL. La lectura de roles ocurre después de adquirir el bloqueo. La validación, las escrituras nativas, la revisión y el evento se confirman juntas; un error revierte todo.

Además se bloquea el recurso con `FOR UPDATE` y se exige `expectedVersion`. Dos decisiones sobre el mismo estado, dos ediciones con la misma precondición y dos publicaciones de la misma aprobación solo permiten una operación válida. Si la revocación confirma primero, una publicación en espera ve el permiso retirado. Si publicar obtiene primero el bloqueo, confirma antes de la revocación: es el orden serial válido, no una promesa de cancelar operaciones ya confirmadas.

El adaptador 3.93.0 expone la conexión Drizzle transaccional en `db.sessions[transactionID].db`; el pequeño puente tipado de `authority.ts` usa esa conexión. Toda operación Payload relacionada recibe el mismo `req`. No se reutilizan transacciones del llamador ni claims de autoridad antiguos. Revisar esta integración y repetir las pruebas antes de actualizar Payload.

Las escrituras nativas de las colecciones compuestas requieren una capacidad privada por identidad de `req` en un WeakSet, habilitada únicamente mientras el servicio ejecuta su escritura. No se transmite por JSON, headers o `req.context`. Las operaciones internas que consultan versiones usan `overrideAccess: true` después de autorizar; las escrituras utilizan `overrideAccess: false`. Ningún endpoint acepta una opción para activar esa capacidad. El acceso SQL directo, las credenciales de propietario de la base y el código servidor desplegado pertenecen al límite de confianza del operador.

No existe ruta GraphQL en el CMS ni tareas/jobs editoriales configurados. Una integración futura debe pasar por el mismo servicio, no crear otra vía de escritura privilegiada.

## Contrato de integración para TER-10 y TER-13

TER-10 puede registrar `editorialCollection(slug, fields)` de `apps/cms/src/editorial/collection.ts`. La fábrica compone access control, versiones, guards y `POST /api/<slug>/editorial`. Los campos deben ser persistidos, planos, no localizados y tener nombres no reservados; Rich Text y relaciones se conservan como valores del snapshot. Arrays, grupos, bloques, joins, campos UI y campos localizados se rechazan. Ampliarlos exige definir y probar su contrato de revisión; no habilitar localización sin separar revisiones por locale.

Ejemplos del cuerpo de los comandos:

```json
{ "action": "create", "siteId": "illapa-en", "content": { "title": "Example" } }
```

```json
{ "action": "approve", "id": "1", "expectedVersion": "2" }
```

`edit` añade `content` al segundo formato. La respuesta es `{ id, version, state }`. Conservar la versión devuelta para las siguientes acciones. Para Local API, crear un `PayloadRequest` autenticado con `createLocalReq` y llamar a `editorialCommand(req, slug, fields, input)`: slug y fields proceden de configuración servidor, nunca de parámetros HTTP. No usar `payload.update` como atajo ni añadir endpoints que acepten un usuario arbitrario.

TER-10 sigue siendo responsable de modelos comerciales, validaciones propias del contenido, dependencias, medios y experiencia editorial. El Admin Panel sigue limitado a administradores globales; TER-9 ofrece el servicio y sus endpoints, no una interfaz de revisión para miembros. TER-13 definirá los contratos de lectura pública y deberá resolver qué snapshot aprobado/publicado exponer. Actualmente incluso el contenido publicado requiere membresía: no hay acceso público implícito.

La colección `editorial-fixture` vive exclusivamente en `test/editorial.config.ts`. Producción no importa ese archivo. Su configuración y esquema exigen la base `illapa_editorial_test`; CI selecciona explícitamente esa configuración en un checkout desechable para construir el servidor REST. La configuración y las migraciones de producción no registran la colección fixture.

## Operación, migraciones y recuperación

`20261118_150915_ter9_memberships` agrega la colección, índice compuesto, ledger y auditoría con triggers. No cambia usuarios ni concede permisos existentes. `push: false` sigue activo. Las tablas editoriales SQL se mantienen mediante migraciones explícitas; no activar schema push ni tratarlas como colecciones comerciales.

Aplicar preflight, backup restaurado en clon y `pnpm --filter @illapa/cms migrate` según el [runbook PostgreSQL](../runbooks/POSTGRESQL.md). El down también exige la identidad desechable con OID/caducidad de TER-8 y elimina la nueva evidencia: nunca es rollback operativo. Recuperar mediante dump/restore a otra base, con código compatible. CI comprueba down/up de toda la cadena y restaura también un backup con versiones nativas, concesiones y eventos reales, comparando todos los datos y el trigger de inmutabilidad restaurado.

Para revocar, un administrador distinto elimina la concesión con `DELETE /api/site-memberships/<id>` autenticado, o Local API con `user` y `overrideAccess: false`. No editar el rol. Comprobar la eliminación y `membership_events`, y repetir una operación con el JWT anterior: debe ser denegada para ese rol/sitio. Antes de eliminar una cuenta con concesiones, revocarlas explícitamente. Un sitio referenciado por revisiones no se elimina: archivarlo. Los enlaces requeridos y la auditoría no deben eliminarse por cascada.

## Evidencia y riesgos para Code Review

La [CI del PR](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/6/checks) ejecuta ambos jobs obligatorios: `verify` y `editorial-integration`. La [ejecución 44335462029](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/actions/runs/44335462029) verificó ambos sobre `a9ee781`: instalación congelada, lint, typecheck, build, 15 tests existentes, regresiones TER-8 con REST/Local API, migraciones limpias, down/up y recuperación; además, la integración editorial real y recuperación con evidencia. También comprueba carreras REST/Local entre procesos y observa `pg_stat_activity` para confirmar la publicación bloqueada detrás de una revocación. El estado definitivo debe verificarse contra el HEAD final del PR.

La suite editorial cubre membresías múltiples, aislamiento, concesiones duplicadas, ausencia de privilegios implícitos/self grants, lectura de borradores, separación autor/revisor, rechazo de estados/sitios arbitrarios, bypasses nativos/restore, versiones antiguas y alteradas, decisiones simultáneas, edición durante revisión, publicación doble y revocaciones. Escanea los logs del servidor buscando contraseñas, JWT, emails, salts y hashes reales del ensayo. No sustituye estas comprobaciones por mocks ni inspecciones de archivos.

Riesgos que requieren revisión:

1. El bloqueo global compartido privilegia seguridad y claridad sobre concurrencia entre sitios; medir contención antes de incorporar cargas comerciales. Cualquier partición futura debe mantener el orden con revocaciones de Users.
2. El puente de transacciones utiliza una estructura del adaptador fijado; no actualizar dependencias sin repetir integración. Versiones y eventos crecen sin poda: falta una política de retención que preserve evidencia referenciada.
3. No se certifican colecciones comerciales, contenido localizado/compuesto, medios gobernados, publicación pública, interfaz editorial ni operación de producción. Tampoco se protege contra un propietario de PostgreSQL que desactive triggers deliberadamente.

No se realizó merge ni despliegue. No hay herramienta Linear conectada en esta sesión: el ticket no se modificó. Estado recomendado cuando el HEAD final esté verde: **In Review**, nunca Done antes de aprobación y merge.
