# TER-9: autorización y revisión editorial

Base reutilizable para el CMS de Illapa, sobre Payload **3.93.0** y PostgreSQL **17**. TER-10 registra Pages, Articles, Tours, Destinations y Experiences sobre esta base; Categories no se agrega sin una responsabilidad independiente. No habilita una API pública de contenido. PR: [#6](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/6); ticket: [TER-9](https://linear.app/terandes/issue/TER-9).

## Membresías y permisos

`site-memberships` guarda una concesión por usuario, sitio y rol configurable. `global-grants` concede roles globales, incluidas las capacidades de plantillas. Un usuario puede acumular roles de un sitio. Cada decisión utiliza la autoridad vigente. El administrador global recibe todas las capacidades en los sitios no archivados y en los módulos globales. El idioma del contenido sigue el sitio activo.

Capacidades iniciales de los presets. Sus capacidades se pueden editar desde Usuarios.

| Operación | Editor del sitio | Revisor del sitio | Publicador del sitio | Administrador global |
| --- | --- | --- | --- | --- |
| Leer contenido del sitio, incluidos borradores | Sí | Sí | Sí | Sí, en sitios no archivados |
| Crear/editar borrador | Sí | No | No | Sí |
| Solicitar revisión/devolver a borrador | Sí | No | No | Sí |
| Aprobar/rechazar | No | Sí, si no es autor | No | Sí, si no es autor |
| Publicar versión aprobada | No | No | Sí | Sí |
| Crear/revocar membresías | No | No | No | Sí, de otro usuario |
| Actualizar una membresía existente | No | No | No | Sí, de otra persona |
| Publicar directamente | No (activable, ver abajo) | No | No | Sí, en sitios activos |

El preset Editor no incluye de inicio `pages.publish.direct`. HU-05 (RF-16) lo activa por configuración, sin migración: un administrador añade la capacidad al rol y crea en cada sitio una revisión de la política de Páginas con publicación directa ([procedimiento](../runbooks/EDITOR_DIRECT_PUBLICATION.md)). Sin esa política del sitio la capacidad no tiene efecto. El historial de la página muestra el correo de quien publicó a cualquier persona que ya puede leer esa página.

Estos permisos también están sujetos al ciclo de vida del sitio descrito abajo; tener una membresía no permite escribir en un sitio archivado ni publicar en un sitio draft.

Combinar editor y revisor no permite aprobar una versión propia. El publicador puede ser autor si otra persona autorizada revisó la versión. Usuarios bloqueados o eliminados carecen de autoridad. El bootstrap CLI, los perfiles propios, las sesiones y la protección del último administrador de TER-8 se conservan.

Una persona con gestión de membresías puede conceder las capacidades que posee en el ámbito de destino a una cuenta elegible. La aplicación vuelve a comprobar la cuenta y sus permisos en PostgreSQL bajo el bloqueo de autoridad. Los cambios de membresía dejan evidencia con actor, usuario, sitio, rol, operación y fecha UTC. Cada cuenta necesita a otra persona para cambiar sus concesiones. La gestión de cuentas, las reglas de recuperación y la elegibilidad para ejercer autoridad se describen en [Identidad y separación de funciones](IDENTITY_AUTHORITY.md).

## Rechazo temprano y errores externos

El endpoint exige una identidad `users` válida antes de leer el cuerpo JSON. El servicio compartido hace la misma comprobación para Local API y consulta el usuario vigente, no bloqueado, mediante una lectura sin transacción. Una solicitud anónima, de otra colección, con usuario inexistente o bloqueado se rechaza antes de `beginTransaction` y antes del guard global. Esto es una barrera inicial, no una decisión de autorización: dentro de la transacción se vuelven a consultar la identidad y la capacidad efectiva después de adquirir el bloqueo. Una revocación concurrente sigue siendo efectiva.

Para un actor sin la capacidad requerida, crear en un `siteId` inexistente y crear en uno existente sin acceso producen exactamente el mismo **403** y mensaje `Recurso editorial no disponible.`. La misma regla se aplica al lookup de documentos en comandos editoriales. El endpoint administrativo Sites conserva la política de TER-8 y también se prueba por REST contra IDs existentes/inexistentes con actores no administradores. No se promete igualdad de tiempos; se evita diferenciar existencia mediante código o cuerpo de respuesta. Los errores de ciclo de vida se emiten únicamente después de comprobar la membresía/rol.

## Ciclo de vida del sitio

| Estado de Sites | Lectura con membresía | Crear/editar y revisar con el rol adecuado | Publicar una revisión aprobada |
| --- | --- | --- | --- |
| `draft` | Permitida | Permitido, incluidos envío, devolución, aprobación y rechazo | Denegado |
| `active` | Permitida | Permitido | Permitido con todas las comprobaciones editoriales |
| `archived` | Permitida, también para borradores | Denegado: todas las acciones editoriales quedan congeladas | Denegado |

Un rechazo por ciclo de vida devuelve **409**, no crea una revisión ni consume una aprobación ni agrega un evento editorial exitoso. Archivar conserva snapshots, concesiones, decisiones y auditoría; no convierte documentos publicados en borradores. Reactivar tampoco publica automáticamente: una aprobación conservada solo puede consumirse si aún coinciden versión/huella, último estado y permisos vigentes del publicador/revisor. Editar después de reabrir genera otra revisión e invalida la autorización previa normalmente.

El estado se lee bajo `SELECT ... FOR SHARE` en la fila de Sites y ese bloqueo se conserva hasta el commit. Si archivar está escribiendo primero, la publicación espera y observa `archived`; si el comando editorial adquirió primero el bloqueo compartido, el cambio de estado espera a su commit. Esto también cubre un cambio concurrente a `draft`. Se usan los controles de filas ya existentes de PostgreSQL, sin migración adicional ni alteración de las protecciones de TER-8.

`active` habilita únicamente esta elegibilidad editorial privada. Ningún estado verifica dominios, modifica DNS ni activa rutas públicas; los dominios permanecen `pending`. Archivar no implementa retirada de una futura API pública: TER-13 todavía debe definir ese contrato. La lectura editorial requiere una capacidad vigente en el ámbito del sitio.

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

Después de superar la preautenticación de solo lectura, cada comando crea una transacción real del adaptador PostgreSQL con aislamiento READ COMMITTED. Antes de la revalidación de autoridad actualiza `illapa_authority_guard`, la misma fila que serializa cambios de Users en TER-8. Membresías también utilizan esa fila, tanto en hooks como en trigger SQL. La decisión de roles ocurre después de adquirir el bloqueo y el ciclo de vida se comprueba bajo el bloqueo de fila de Sites. La validación, las escrituras nativas, la revisión y el evento se confirman juntas; un error revierte todo.

Además se bloquea el recurso con `FOR UPDATE` y se exige `expectedVersion`. Dos decisiones sobre el mismo estado, dos ediciones con la misma precondición y dos publicaciones de la misma aprobación solo permiten una operación válida. Si la revocación confirma primero, una publicación en espera ve el permiso retirado. Si publicar obtiene primero el bloqueo, confirma antes de la revocación: es el orden serial válido, no una promesa de cancelar operaciones ya confirmadas.

El adaptador 3.93.0 expone la conexión Drizzle transaccional en `db.sessions[transactionID].db`; el pequeño puente tipado de `authority.ts` usa esa conexión. Toda operación Payload relacionada recibe el mismo `req`. No se reutilizan transacciones del llamador ni claims de autoridad antiguos. Revisar esta integración y repetir las pruebas antes de actualizar Payload.

Las escrituras nativas de las colecciones compuestas requieren una capacidad privada por identidad de `req` en un WeakSet, habilitada únicamente mientras el servicio ejecuta su escritura. No se transmite por JSON, headers o `req.context`. Las operaciones internas que consultan versiones usan `overrideAccess: true` después de autorizar; las escrituras utilizan `overrideAccess: false`. Ningún endpoint acepta una opción para activar esa capacidad. Las credenciales de propietario y superusuario de la base y el código servidor desplegado quedan fuera de la frontera de confianza. Desde TER-34 (propuesto) la aplicación usa un rol runtime sin DDL y la base vuelve a comprobar cada evento editorial, revisión y transición de medios; quien robe esa credencial aún puede suplantar a miembros reales con los roles necesarios. Ver [roles PostgreSQL y frontera de confianza](DATABASE_ROLES.md).

No existe ruta GraphQL en el CMS ni tareas/jobs editoriales configurados. Una integración futura debe pasar por el mismo servicio, no crear otra vía de escritura privilegiada.

## Contrato de integración para TER-10 y TER-13

TER-10 registra `editorialCollection(slug, fields)` de `apps/cms/src/editorial/collection.ts`. La fábrica compone access control, versiones, guards y `POST /api/<slug>/editorial`. TER-10 amplía el contrato a arrays, grupos, bloques aprobados, Rich Text limitado y relaciones autorizadas por sitio. Sus valores completos participan en la huella determinista; se rechazan campos localizados, JSON libre, joins, uploads y campos UI. No habilitar localización sin separar revisiones por locale. Ver [modelos, validación y panel TER-10](../content-model/EDITORIAL_MODELS.md).

Ejemplos del cuerpo de los comandos:

```json
{ "action": "create", "siteId": "illapa-en", "content": { "title": "Example" } }
```

```json
{ "action": "approve", "id": "1", "expectedVersion": "2" }
```

`edit` añade `content` al segundo formato. La respuesta es `{ id, version, state }`. Conservar la versión devuelta para las siguientes acciones. Para Local API, crear un `PayloadRequest` autenticado con `createLocalReq` y llamar a `editorialCommand(req, slug, fields, input)`: slug y fields proceden de configuración servidor, nunca de parámetros HTTP. No usar `payload.update` como atajo ni añadir endpoints que acepten un usuario arbitrario.

TER-10 implementa cinco modelos, validación de referencias, registro SQL de rutas y el espacio editorial `/admin/editorial`. El panel permite miembros con concesiones vigentes; las APIs administrativas conservan su autorización propia. TER-11 gobierna la carga, la revisión y la entrega privada de archivos por sitio. Consulte el [contrato de medios y recuperación](../content-model/MEDIA.md). TER-13 definirá los contratos de lectura pública y deberá resolver qué snapshot aprobado/publicado exponer. Actualmente incluso el contenido publicado requiere membresía: no hay acceso público implícito.

La colección `travel-resources` vive exclusivamente en `test/editorial.config.ts`. Producción no importa ese archivo. Su configuración y esquema exigen la base `illapa_editorial_test`; CI selecciona explícitamente esa configuración en un checkout desechable para construir el servidor REST. La configuración y las migraciones de producción no registran la colección fixture.

## Operación, migraciones y recuperación

`20261118_150915_ter9_memberships` agrega la colección, índice compuesto, ledger y auditoría con triggers. No cambia usuarios ni concede permisos existentes. `push: false` sigue activo. Las tablas editoriales SQL se mantienen mediante migraciones explícitas; no activar schema push ni tratarlas como colecciones comerciales.

Aplicar preflight, backup restaurado en clon y `pnpm --filter @illapa/cms migrate` según el [runbook PostgreSQL](../runbooks/POSTGRESQL.md). El down también exige la identidad desechable con OID/caducidad de TER-8 y elimina la nueva evidencia: nunca es rollback operativo. Recuperar mediante dump/restore a otra base, con código compatible. CI comprueba down/up de toda la cadena y restaura también un backup con versiones nativas, concesiones y eventos reales, comparando todos los datos y el trigger de inmutabilidad restaurado.

Para revocar, un operador autorizado elimina la concesión con `DELETE /api/site-memberships/<id>` autenticado, o Local API con `user` y `overrideAccess: false`. Para modificarla, abre la membresía en el panel y guarda el nuevo rol. PostgreSQL conserva en la misma transacción la revocación y el alta. Comprobar la eliminación y `membership_events`, y repetir una operación con el JWT anterior: debe ser denegada para ese rol/sitio. Antes de eliminar una cuenta con concesiones, revocarlas explícitamente. Un sitio referenciado por revisiones no se elimina: archivarlo. Los enlaces requeridos y la auditoría no deben eliminarse por cascada.

## Evidencia y riesgos para Code Review

La [CI del PR](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/6/checks) ejecuta ambos jobs obligatorios: `verify` y `editorial-integration`. La [ejecución 44357316035](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/actions/runs/44357316035) verificó ambos sobre `4baff16`, antes de esta actualización documental: instalación congelada, lint, typecheck, build, 15 tests existentes, regresiones TER-8 con REST/Local API, migraciones limpias, down/up y recuperación; además, la integración editorial real y recuperación con evidencia. El estado definitivo debe verificarse contra el HEAD final del PR.

Las correcciones del review se prueban sin mocks de autorización: un contador alrededor del adaptador real confirma cero inicios de transacción para identidades rechazadas; una conexión PostgreSQL mantiene ocupado el guard mientras solicitudes anónimas REST/Local API deben fallar sin esperar ni encolarse. Se comparan exactamente status y cuerpo de Sites existentes/inexistentes con el mismo actor sin autoridad. Se prueban todos los comandos congelados en `archived`, lectura autorizada, preparación/revisión en `draft`, publicación privada en `active`, conservación de evidencia y dominios `pending`.

También se observa `pg_stat_activity` para confirmar publicaciones realmente bloqueadas detrás de una revocación y de un archivado concurrente. El observador llama `pg_stat_clear_snapshot()` entre sondeos: PostgreSQL retiene la captura de actividad durante una transacción; ver la [documentación de PostgreSQL 17](https://www.postgresql.org/docs/17/monitoring-stats.html#MONITORING-STATS-VIEWS). La prueba conserva la exigencia de ver la espera y el rechazo posterior, sin sustituirla por una simulación ni deshabilitar controles.

La suite editorial cubre membresías múltiples, aislamiento, concesiones duplicadas, ausencia de privilegios implícitos/self grants, lectura de borradores, separación autor/revisor, rechazo de estados/sitios arbitrarios, bypasses nativos/restore, versiones antiguas y alteradas, decisiones simultáneas, edición durante revisión, publicación doble y revocaciones. Escanea los logs del servidor buscando contraseñas, JWT, emails, salts y hashes reales del ensayo. No sustituye estas comprobaciones por mocks ni inspecciones de archivos.

Riesgos que requieren revisión:

1. El bloqueo global compartido privilegia seguridad y claridad sobre concurrencia entre sitios; medir contención antes de incorporar cargas comerciales. Cualquier partición futura debe mantener el orden con revocaciones de Users.
2. El puente de transacciones utiliza una estructura del adaptador fijado; no actualizar dependencias sin repetir integración. Versiones y eventos crecen sin poda: falta una política de retención que preserve evidencia referenciada.
3. No se certifican colecciones comerciales, contenido localizado/compuesto, medios gobernados, publicación pública, interfaz editorial ni operación de producción. Tampoco se protege contra un propietario o superusuario de PostgreSQL que desactive triggers deliberadamente; desde TER-34 la aplicación no usa esas credenciales ([roles](DATABASE_ROLES.md)).

No se realizó merge ni despliegue. No hay herramienta Linear conectada en esta sesión: el ticket no se modificó. Estado recomendado cuando el HEAD final esté verde: **In Review**, nunca Done antes de aprobación y merge.

## Seguimiento TER-10: cuerpo estructurado

`src/editorial/lexical.ts` acepta una gramática cerrada y el LinkNode interno v3 de Payload. Sus referencias primitivas se autorizan por sitio bajo el mismo guard TER-9 y se revalidan al publicar. No se aceptan HTML, CSS, URLs inline externas ni documentos poblados. La huella incluye encabezados, orden, formatos y destino de cada enlace. Las pruebas manipulan una referencia directamente en JSONB después de aprobar y comprueban el rechazo; también revocan al revisor y rechazan la publicación.

El adaptador del panel no agrega privilegios ni habilita escrituras nativas. Conservar el borrador ante errores y navegación no constituye autosave ni almacenamiento persistente. La decisión de descartar usa un diálogo modal y el navegador controla el aviso de salida. Un POST reconocido con GET fallido conserva identidad y versión para reintentar un edit; una respuesta POST perdida sigue siendo un caso de resultado incierto, sin promesa de idempotencia.

## Medios retirados y cargas

El publicador del sitio registra el motivo de retirada en `media_withdrawals` y un evento `withdraw` en `media_events`. La clave única identifica el medio inmutable y su UUID. El bloqueo de autoridad serializa publicación, retirada y asociación de revisiones. La consulta que autoriza cada descarga establece el orden frente a la retirada. Conserve el historial de licencias y actores para auditoría.

Cada editor dispone de 20 intentos de decodificación por minuto en total. El límite acota la transformación de imágenes de hasta 32 megapíxeles y 12 MiB por archivo. Se comprueba de nuevo su autoridad dentro de la transacción antes de escribir archivos. La reconciliación usa el mismo bloqueo y un margen de 24 horas para recuperar escrituras parciales. Los PDF permanecen privados y requieren revisión adicional antes de cualquier entrega anónima.

## TER-44 · Gobierno del flujo

En **Policy Delegations**, el administrador global introduce el identificador estable del sitio, selecciona otro usuario y guarda `grant` o `revoke`. El delegado puede entrar al panel para gestionar políticas de ese sitio. Su acceso a borradores y sus acciones editoriales siguen dependiendo de las membresías. La auditoría conserva una referencia al usuario delegado incluso después de revocar. Esa referencia impide borrar físicamente su cuenta. La revocación y el bloqueo de la cuenta siguen disponibles.

En **Editorial Policies**, cree una fila con el mismo Site ID, el modelo y la siguiente versión consecutiva desde 1. Por ejemplo, artículos puede exigir dos revisores, mientras páginas exige uno y activa *Require publisher distinct from author and reviewers*. Se admiten de uno a ocho revisores distintos con membresía de revisor del sitio. Si se indica un rol adicional, cada aprobador debe conservar ambos roles hasta publicar. La opción de solo revisión bloquea la publicación de esa ronda. Un voto parcial deja el documento en revisión. Para sustituir una política, cree otra versión. El envío inicial fija la versión, y volver a enviar después de una devolución selecciona la vigente. Si otro administrador guarda antes la misma versión, recargue el listado antes de reintentar.

El historial del endpoint privado del workspace devuelve `policy_id`, `policy_revision`, `required_reviewers`, `independent_publisher`, `extra_reviewer_role` y `review_only` en el evento de envío. Una referencia nula representa el flujo TER-9. La presentación del quórum en EditorialWorkspace queda pendiente. Véase [ADR-006](../adr/ADR-006-editorial-policies.md).

En **Políticas editoriales**, active **Permitir publicación directa** para Páginas. Puede seleccionar perfiles concretos o dejar la lista vacía para todos los perfiles. La versión más reciente rige la operación directa. El modo directo admite un borrador vigente en sitio activo. Requiere `pages.publish.direct` para los miembros y está disponible para los administradores globales. El evento conserva el modo y la versión exacta. La ruta conserva la huella verificable y el revisor queda vacío en modo directo. [ADR-008](../adr/ADR-008-authorization-and-publication.md).

## TER-42 · Registros declarativos en el flujo editorial

Los registros declarativos usan las mismas tablas de estado, revisiones y eventos, la misma separación de funciones y las políticas TER-44 (modelo `declarative-entries`), mediante `POST /api/declarative-entries/workflow`. La revisión es la copia inmutable de `declarative_events` con su huella. Diferencias: ningún autor de alguna revisión del registro puede revisarlo; existen `withdraw` y `archive`, sujetas a `pages.publish`. La lectura pública exige además una decisión de exposición gobernada, de cuatro ojos, sobre la versión exacta del tipo. El administrador global puede ejercer las capacidades del flujo conservando sus requisitos de revisión. Detalle, límites y decisiones pendientes en [ADR-004](../adr/ADR-004-declarative-content.md).
