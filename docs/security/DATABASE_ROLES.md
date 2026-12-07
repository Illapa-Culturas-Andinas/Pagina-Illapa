# Roles PostgreSQL del CMS y frontera de confianza (TER-34)

**Estado: propuesto.** Implementado en el candidato `agent/illapa-ter42-db-roles` (sobre PR #27), sin aprobación humana, sin despliegue y sin CI remoto (GitHub Actions bloqueado por facturación). Las afirmaciones de este documento se apoyan en `apps/cms/test/security.integration.ts` y en las suites existentes ejecutadas localmente contra PostgreSQL 17.

Piezas:

- `infrastructure/database/roles.sql`: provisión idempotente de roles (psql 15+).
- Migración `20261127_100001_db_authority`: defensas en la base y la función `illapa_apply_privileges()`, que contiene la matriz de privilegios.
- `apps/cms/src/collections/Users.ts`: protección del último administrador en la aplicación.
- `apps/cms/src/operations/attestation.ts`: firma de la aplicación (atestación) de cada decisión gobernada; `apps/cms/scripts/attestation-key.ts` (`pnpm --filter @illapa/cms attestation:key`) instala, rota o retira la clave en la base.
- Migración `20261202_120000_identity_attestation` y `apps/cms/src/operations/identityAttestation.ts`: atestación de las escrituras de identidad y autoridad (cuentas, sesiones, membresías, delegaciones y políticas), con la misma clave (ver «Atestación de identidad»).
- `.github/scripts/authority-down-up.sh` y `apps/cms/test/authority-down.integration.ts`: `migrate:down/up` de la migración de identidad y de la de autoridad con el rol runtime operativo en ambos estados.
- Job de CI `declarative-integration`: provisión, migración como propietario y servidor como rol runtime.

## Roles

| Rol | Uso | Atributos | Nunca |
| --- | --- | --- | --- |
| `illapa_owner` | Propietario de la base y de todo el esquema `public`; ejecuta migraciones (DDL) y restauraciones | LOGIN, sin superusuario, CREATEROLE, CREATEDB, replicación ni BYPASSRLS | Credencial de la aplicación en ejecución, del frontend o de `apps/api` |
| `illapa_app` | `DATABASE_URL` del CMS en ejecución (Next/Payload, REST, Local API, scripts de aplicación) | LOGIN, mismos atributos negativos; sin TEMP, sin CREATE en el esquema | Propietario, miembro de otro rol, migrador |
| `illapa_readonly` | `pg_dump` de respaldo y consultas de auditoría | LOGIN, `default_transaction_read_only=on` | Escritura |

Ningún rol es miembro de otro; el script falla si detecta esa membresía. El superusuario del clúster (por ejemplo `illapa` en la imagen Docker) solo ejecuta `roles.sql`.

## Frontera de confianza

**Fuera de la frontera (no restringidos por este diseño):** el superusuario y cualquier administrador de la plataforma PostgreSQL; `illapa_owner`, que puede eliminar o desactivar triggers, reemplazar funciones, leer `illapa_vault` y cambiar privilegios (sus sesiones tampoco necesitan atestación); quien controle el código desplegado, el proceso del CMS o su entorno (tiene `DATABASE_URL`, `PAYLOAD_SECRET` e `ILLAPA_ATTESTATION_KEY`: puede firmar cualquier decisión que las reglas de autoridad admitan). Las defensas de esta página no los limitan y no deben presentarse como si lo hicieran.

**Dentro de la frontera:** la credencial `illapa_app` usada sin el proceso del CMS (fuga de la cadena de conexión, un cliente SQL con esa credencial, un componente que la reutilice), quien tenga un respaldo (no contiene la clave) y los errores de la propia aplicación. La aplicación usa un único rol para todas las personas, así que **la base no autentica personas**; lo que sí verifica es que cada decisión gobernada la escribió el proceso del CMS (atestación) y que es coherente con el estado de gobierno que guarda (membresías vigentes, ciclo del sitio, estados, separación de funciones, política fijada).

### Atestación de la aplicación (P1-1)

Antes de insertar cada fila de decisión, el CMS calcula `HMAC-SHA256(ILLAPA_ATTESTATION_KEY, mensaje)` y lo presenta en la variable de transacción `illapa.attestation` como `<id de clave>:<hex>`. El trigger `zz_illapa_attestation` (`SECURITY DEFINER`, se ejecuta después de los triggers de autoridad y verifica la fila final) recalcula el mensaje a partir de la fila y de datos que solo la base conoce, busca la clave activa en `illapa_vault.attestation_keys` y compara en tiempo constante (`illapa_digest_equal`). Si falta, no coincide, la clave está retirada o ya se usó, rechaza con `42501`.

- **Mensaje sin ambigüedad:** etiqueta `illapa-attestation/v1`, número de elementos y, por elemento, `0x00` (NULL) o `0x01` + longitud UTF-8 de 4 bytes big-endian + bytes. Elementos: tipo (tabla), nonce de instancia, transacción (`pg_current_xact_id()`, xid8, nunca se repite en un clúster) y los campos de la tabla siguiente. Implementado igual en `illapa_attestation_message` y `attestationMessage`; HMAC en SQL sobre `sha256()` del núcleo de PostgreSQL 17 (RFC 2104, comprobado con los vectores 2 y 6 de RFC 4231).
- **Sin repetición ni reutilización:** el mensaje incluye la transacción y `illapa_vault.instance.nonce` (UUID aleatorio que se regenera al recrear el vault: instalación, restauración, `down/up`), así que una atestación capturada no sirve en otra transacción ni en otra generación de la base aunque los identificadores de transacción coincidan; cada atestación verificada se registra en `illapa_attestations` con el `sha256` del mensaje como clave única, así que tampoco sirve dos veces en la misma transacción; y está ligada a todos los campos de su fila y a su tipo.
- **Fail-closed:** sin `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY` válidos el CMS responde 503 a esos comandos; sin clave instalada en la base, la base los rechaza.

| Decisión | Tabla (tipo) | Campos firmados (además de tipo, instancia y transacción) |
| --- | --- | --- |
| TER-9/10, taxonomías, ajustes y declarativos: `create`, `edit`, `submit` (política), `approve`, `reject`, `return`, `publish`, `withdraw`, `archive` | `editorial_events` | colección, documento, revisión, actor, acción, política, slug anterior y nuevo, sitio (leído de `editorial_resources`) |
| Evidencia de revisión (huella) | `editorial_revisions` | colección, documento, revisión, autor, sitio, huella |
| Publicación de una ruta | `route_events` | sitio, colección, documento, revisión, ruta anterior y nueva, actor, revisor, motivo, decisión, nota |
| Medios: `submit`, `return`, `approve`, `publish`, `withdraw`, `supersede`, `correct` | `media_events` | medio, revisión, acción, actor, sitio (de `media`) |
| Retirada de un medio | `media_withdrawals` | medio, actor, motivo, sitio |
| Exposición declarativa `enable`/`disable` | `declarative_exposures` | versión, sitio, actor, decisión, motivo |
| Activación de un sitio (también revertir un archivado) | `sites` (transición a `active`) | clave pública del sitio, administrador (`illapa.actor`, o ninguno en provisión de servidor) |

### TER-45 · Roles y concesiones configurables

El runtime conserva los privilegios de DML que necesitan los formularios de Payload. `illapa_authorization_actor` comprueba una firma que incluye la identidad del actor, el nonce y la transacción. Los triggers de roles y concesiones vuelven a comprobar el permiso de gestión, el ámbito, la titularidad de las capacidades y la independencia del operador. `illapa_app` consulta el catálogo, las capacidades normalizadas y la auditoría con privilegios de lectura. La base actualiza estos registros derivados mediante triggers del propietario.

La matriz de privilegios se reaplica con `roles.sql` durante la instalación o restauración. La publicación añade el modo a la atestación editorial y firma modo y huella en la evidencia de ruta. [ADR-008](../adr/ADR-008-authorization-and-publication.md).

## Atestación de identidad (P1 de identidad)

Cierra la cadena «cuentas y membresías por SQL → inicio de sesión en el CMS → publicación → lectura anónima» que la revisión independiente reprodujo con solo `illapa_app`.

- **Control.** El trigger `zz_illapa_identity_attestation` (`illapa_identity_guard`, `SECURITY DEFINER`, el último de los BEFORE ROW) rechaza con `42501` toda fila que una sesión runtime inserte, actualice o borre en `users`, `users_sessions` y `site_memberships`, o inserte en `policy_delegations` y `editorial_policies`, salvo que la transacción presente en `illapa.identity_attestation` el valor `<id de clave>:<hex>` = `HMAC-SHA256(clave, mensaje)` con el mismo formato de mensaje que las decisiones y los elementos `identity`, nonce de instancia y transacción (sin campos). La clave es la de `illapa_vault` y la misma `ILLAPA_ATTESTATION_KEY` del CMS; no hay clave ni rotación nuevas. Las sesiones del propietario están exentas, como en las decisiones. Los triggers de autoridad (último administrador, auditoría de membresías con administrador distinto, gobierno de políticas) se ejecutan antes y siguen aplicándose también con atestación.
- **Por transacción, no por fila.** Payload escribe estas tablas con valores que la aplicación no conoce antes de la escritura (hash y sal, contadores de intentos, sesiones reescritas, marcas de tiempo). La atestación afirma «esta transacción la abrió el proceso del CMS», que es justo lo que la credencial runtime sola no puede producir; qué filas escribe el CMS lo deciden el control de acceso de Payload, los hooks y los triggers de autoridad. Una transacción no se repite en el clúster y el nonce cambia con cada generación del vault: un valor capturado no sirve en otra transacción (probado), ni con otro secreto, otro id, un digest arbitrario o una atestación de decisión (y a la inversa). No se registra en `illapa_attestations` (el inicio de sesión fallido es anónimo y la tabla crecería sin límite).
- **Aplicación.** `attestIdentityWrites` envuelve el adaptador de Payload (`create`, `updateOne`, `updateMany`, `deleteOne`, `deleteMany`, `upsert`) para las colecciones `users`, `site-memberships`, `policy-delegations` y `editorial-policies`: atesta la transacción de la petición justo antes de la escritura o, si Payload escribe fuera de transacción (contador de intentos y bloqueo, reserva de restablecimiento de contraseña), abre una transacción corta propia, atestada y confirmada tras la escritura (la misma visibilidad que la sentencia autocommit que sustituye). Sin `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY` válidos responde 503 y no escribe: **sin la clave nadie puede iniciar sesión** (el inicio de sesión escribe la sesión).
- **Prueba.** `test:security` (sección 10, job `declarative-integration`): un pool propio con `DATABASE_URL` de `illapa_app`, sin clave y sin Payload, repite la cadena; con la atestación (control positivo) llega a la lectura anónima 200; sin ella falla en la primera escritura (`42501`) y el inicio de sesión con la contraseña plantada da 401. Antes de esta migración la misma prueba completaba la cadena (verificado eliminando los triggers en una base desechable). La sección 10b comprueba bloqueo por intentos, desbloqueo, restablecimiento de contraseña, refresco y cierre de sesión a través del CMS, y el 503 sin clave; las suites declarativas, la provisión inicial en tabla vacía y las demás pruebas de membresías y último administrador.

**Decisión: atestar (a) y no separar la credencial (b).** Una credencial `illapa_auth` con GRANT mínimos exigiría que Payload usara dos conexiones dentro de una misma operación: el inicio de sesión actualiza `users` y `users_sessions` en una transacción y la concesión de una membresía comparte transacción con el guard de autoridad y su auditoría. Separarlas rompe la atomicidad o requiere reescribir el adaptador, y el proceso del CMS guardaría igualmente las dos cadenas de conexión: protege frente a la fuga de una sola cadena, la misma propiedad que da la atestación, con un segundo secreto que rotar. La atestación reutiliza el vault, la rotación sin corte, la exclusión de respaldos y la restauración ya probadas, y solo añade triggers sin cambiar privilegios. Lo que (b) daría y (a) no: impedir que la credencial runtime **lea** hashes y sesiones; con (a) esa lectura sigue siendo posible (ver límites).

Derivado en la base, nunca escrito por el rol runtime (P1-2):

- **Rutas públicas.** La lectura pública confía en `route_claims` con `state='published'` y en el último `route_events` de esa ruta. Un `route_events` exige su atestación y, al confirmar, la publicación editorial atestada en la misma transacción para el mismo sitio, documento y revisión (`illapa_route_event_decision`). El estado `published` de la reserva lo escribe solo `illapa_route_publication` (`SECURITY DEFINER`) a partir de ese evento; `illapa_route_claim_guard` rechaza al rol runtime cualquier alta, baja o cambio que toque una reserva publicada.
- **Relaciones publicadas** (`content_links` con `slot='published'`: enlaces relacionados y filtros de catálogo): solo cambian en la transacción que publica su documento de origen con atestación.
- **Orden (P1-4).** `illapa_event_order` asigna `id` en `editorial_events`, `route_events`, `media_events` y `declarative_exposures` después de que la sentencia adquiera `illapa_authority_guard` (también `route_events` y `media_withdrawals` lo adquieren ahora): ignora el valor que traiga el escritor runtime, las transacciones se confirman en orden de `id` y una retirada confirmada no puede quedar detrás de una escritura posterior. Se eliminaron los `DEFAULT` y `illapa_app` no tiene privilegios sobre esas secuencias.

Qué lee además la proyección pública y por qué no necesita firma:

| Superficie escribible por `illapa_app` | Efecto de alterarla |
| --- | --- |
| Versiones nativas `_*_v` y sus tablas de bloques | La lectura recalcula la huella contra `editorial_revisions` (clave primaria por colección, documento y revisión; inserción atestada): una alteración da 503 (cierre), no contenido nuevo |
| Tablas principales (`categories`, `tags`, `site_settings`: `_status`, `slug`) y `taxonomy_slug_claims` | Solo filtran: el contenido sale de la última publicación atestada y el slug debe coincidir con su instantánea; si no, 503 o 404 |
| `declarative_entries`/`declarative_events` | Una revisión nueva no es pública sin `publish` atestado de esa revisión y exposición atestada de su versión |
| `declarative_definitions(_attributes)` | Inmutables; una versión nueva es privada hasta una exposición atestada |
| `media` (contenido) | Columnas inmutables desde la creación y fila inmutable al publicarse; la publicación exige el evento atestado |
| `media_locales` | Solo se insertan con el medio en borrador (`illapa_media_locale_authority`) |
| `sites` | `site_id` inmutable; activar exige atestación; archivar o cambiar nombre, mercado o idioma principal no (ver límites) |

### Qué no puede hacer `illapa_app` (probado con SQL directo)

- DDL: crear, alterar o borrar tablas, funciones, esquemas o triggers; reemplazar funciones de trigger (no es propietario).
- Desactivar defensas: `ALTER TABLE … DISABLE TRIGGER`, `SET session_replication_role = replica` (solo superusuario), `SET ROLE`/`SET SESSION AUTHORIZATION` a otro rol, autoconcederse roles, `ALTER ROLE`.
- Sombrear tablas con objetos temporales: no tiene privilegio TEMP y todas las funciones `illapa_*` fijan `search_path = pg_catalog, public, pg_temp`.
- Leer o instalar la clave (`illapa_vault`), llamar al verificador, escribir `illapa_attestations`, usar las secuencias de orden.
- Reescribir o borrar auditoría: `UPDATE`, `DELETE` y `TRUNCATE` sobre `editorial_events`, `editorial_revisions`, `declarative_events`, `declarative_definitions(_attributes)`, `declarative_exposures`, `editorial_policies`, `policy_delegations`, `membership_events`, `media_events`, `media_withdrawals`, `media_locales`, `route_events`, `illapa_attestations` y `payload_migrations` se rechazan por privilegio (42501) y, donde existían, también por trigger. `editorial_resources`, `declarative_entries` y `media` no admiten `DELETE`.
- **Fabricar una publicación o cualquier decisión de la tabla anterior**, aunque nombre a personas reales y vigentes con todos los roles y siga el orden correcto: sin atestación válida se rechaza. Tampoco sirve una atestación legítima repetida en otra transacción, reutilizada en la misma, firmada con otra clave o de otro tipo, ni re-dirigida a otro actor o sitio (todo probado).
- Hacer visible una ruta, moverla, quitarla o cambiar su documento; añadir relaciones publicadas; registrar evidencia de revisión; reactivar un sitio archivado o renombrar su clave pública; añadir textos a un medio ya revisado.
- Además, aun con una firma válida (fallo de la aplicación), las reglas de autoridad siguen rechazando filas incoherentes: un evento `publish` exige recurso y revisión registrados del mismo sitio; revisión vigente; publicador con membresía vigente y cuenta no bloqueada; sitio `active`; último evento `approve`; el quórum de la política fijada en el envío, con aprobadores todavía revisores (y rol adicional) y distintos del autor; política que permita publicar y, si lo exige, publicador independiente (en declarativos, distinto de cualquier autor del registro). Equivalentes para `approve`, `submit`, `withdraw`, `archive`, medios, revisiones y punteros de trabajo.
- Dejar el CMS sin administrador recuperable (ver abajo), también con dos transacciones concurrentes.
- Crear una política no consecutiva, en un sitio archivado, o una delegación a sí mismo o en un sitio archivado.
- **Tomar identidades o concederse autoridad** (sin atestación de identidad): crear cuentas, cambiar hash, sal, correo o rol, poner un token de restablecimiento, desbloquear o bloquear, añadir o borrar sesiones, conceder o revocar membresías nombrando a un administrador real, crear delegaciones o versiones de política. Por tanto no puede iniciar sesión con cuentas fabricadas ni tomadas y publicar a través del CMS (probado de extremo a extremo).

### Qué sigue pudiendo hacer quien robe solo `illapa_app` (sin el proceso del CMS)

> **Hallazgo P1 de identidad: corrección propuesta, pendiente de validación.** La revisión independiente de la segunda ronda (sobre `f76a6e8`) reprodujo con solo `illapa_app` la creación de cuentas y membresías por SQL, el inicio de sesión, la publicación a través del CMS y la lectura anónima. La migración `20261202_120000_identity_attestation` lo corrige con un control en PostgreSQL y una prueba de esa cadena (arriba). La aceptación corresponde a la revisión independiente y a la decisión humana; hasta entonces no debe darse por cerrado.

1. **Leer todos los datos**, incluidos correos, hashes y sales de contraseña (PBKDF2 de Payload, sin secreto de servidor) y los identificadores de sesión. Una contraseña débil puede adivinarse fuera de línea y usarse después en el inicio de sesión del CMS; los identificadores de sesión no bastan sin `PAYLOAD_SECRET`, que firma los JWT. Mitigación: contraseñas largas (la provisión exige 20 caracteres), alertas de inicio de sesión y rotación de contraseñas si se sospecha la fuga. Solo la separación de credenciales con privilegios de columna lo evitaría, a costa de lo descrito en la decisión anterior.
2. **Escribir borradores** en tablas nativas y en `declarative_entries` (suplantando a un editor). No pueden avanzar en el flujo sin decisiones atestadas, pero un revisor desatento podría aprobarlos si se presentan como trabajo legítimo.
3. **Ocultar o degradar (denegación de servicio):** archivar un sitio, alterar versiones nativas o instantáneas para que la lectura falle cerrada (503), borrar reservas no publicadas, cambiar nombre o idioma principal de un sitio (el idioma principal elige entre traducciones ya revisadas de los medios). Ya no puede bloquear cuentas ni cerrar sesiones por SQL.
4. Elevar a otro rol o cambiar el esquema: no.

Mitigación operativa: la credencial `illapa_app` y la clave de atestación solo en el entorno del CMS, en secretos distintos; sin exposición de red de PostgreSQL fuera de la red privada; TLS; rotación (abajo); revisión de la auditoría por personas cuyo nombre aparece en ella.

## Matriz rol × tabla

`illapa_owner` es propietario de todo. `illapa_readonly`: `SELECT` en todas las tablas, vistas y secuencias (incluye datos personales y hashes: es tan sensible como un respaldo). `illapa_app`: sin `TRUNCATE`, `REFERENCES` ni `TRIGGER` en ninguna tabla, y:

| Tablas | SELECT | INSERT | UPDATE | DELETE | Defensa adicional |
| --- | --- | --- | --- | --- | --- |
| `editorial_events` | ✓ | ✓ | — | — | Autoridad del libro, atestación, orden asignado, guard, inmutable |
| `editorial_revisions` | ✓ | ✓ | — | — | Editor vigente; instantánea declarativa; atestación |
| `editorial_resources` | ✓ | ✓ | ✓ | — | Solo revisiones registradas, sitio estable |
| `declarative_events`, `membership_events` | ✓ | — | — | — | Escritos por triggers `SECURITY DEFINER` |
| `declarative_definitions(_attributes)` | ✓ | ✓ | — | — | Triggers de autoridad e inmutables |
| `editorial_policies`, `policy_delegations` | ✓ | ✓ | — | — | Atestación de identidad; triggers de autoridad e inmutables |
| `declarative_exposures` | ✓ | ✓ | — | — | Autoridad, atestación, orden asignado, inmutable |
| `declarative_entries` | ✓ | ✓ | ✓ | — | Actor atestiguado, editor vigente, congelado al archivar |
| `media` | ✓ | ✓ | ✓ | — | Transiciones, revisor independiente, evento diferido |
| `media_events`, `media_withdrawals`, `route_events` | ✓ | ✓ | — | — | Autoridad, atestación, orden asignado (eventos), guard, inmutables; `route_events` deriva la reserva publicada |
| `media_locales` | ✓ | ✓ | — | — | Solo con el medio en borrador; inmutable |
| `illapa_attestations` | ✓ | — | — | — | Lo escribe el verificador `SECURITY DEFINER` |
| `route_claims` | ✓ | ✓ | ✓ | ✓ | Ninguna escritura que toque una reserva publicada |
| `content_links` | ✓ | ✓ | ✓ | ✓ | Relaciones publicadas solo con la publicación atestada |
| `sites` | ✓ | ✓ | ✓ | ✓ | Activación atestada; `site_id` inmutable |
| `illapa_authority_guard` | ✓ | — | solo `revision` | — | Fila de serialización |
| `payload_migrations` | ✓ | — | — | — | Solo el migrador |
| `users`, `users_sessions` | ✓ | ✓ | ✓ | ✓ | Atestación de identidad; último administrador; guard |
| `site_memberships` | ✓ | ✓ | ✓ | ✓ | Atestación de identidad; administrador distinto, inmutables, auditadas |
| Resto (contenido nativo, taxonomías, preferencias, bloqueos de documentos) | ✓ | ✓ | ✓ | ✓ | Las de cada colección |

Base de datos: `CONNECT` solo para los tres roles (revocado a `PUBLIC`, junto con `TEMP`); esquema `public`: `USAGE` para `illapa_app` e `illapa_readonly`, `CREATE` solo para el propietario. Esquema `illapa_vault`: solo el propietario (ni `illapa_app` ni `illapa_readonly`).

### Funciones

| Función | Modo | Motivo |
| --- | --- | --- |
| `illapa_declarative_entry_audit`, `illapa_declarative_definition_seal`, `illapa_membership_audit` | `SECURITY DEFINER` (propietario no superusuario) | Escriben auditoría que `illapa_app` no puede insertar |
| `illapa_identity_guard` | `SECURITY DEFINER` | Lee la clave del vault; exime por `session_user` |
| `illapa_attestation_guard`, `illapa_verify_attestation`, `illapa_attestation_context`, `illapa_attested_publication`, `illapa_route_event_decision`, `illapa_route_publication`, `illapa_published_link_guard`, `illapa_event_order` | `SECURITY DEFINER` | Leen el vault, escriben el registro de atestaciones, derivan reservas publicadas, usan las secuencias; deciden la exención por `session_user` |
| `illapa_route_claim_guard`, `illapa_media_locale_authority` | Invocador | Deciden por `current_user`: propietario solo dentro de la derivación o en sesión del propietario |
| `illapa_install_attestation_key`, `illapa_retire_attestation_key`, `illapa_ensure_vault`, `illapa_apply_privileges` | Propietario | Provisión |
| Resto de `illapa_*` (triggers y ayudantes) | Invocador | Solo leen y rechazan |

Todas fijan `search_path = pg_catalog, public, pg_temp` y tienen `EXECUTE` revocado a `PUBLIC` (los triggers se disparan sin ese privilegio). `illapa_app` solo puede ejecutar los ayudantes que llaman sus triggers (`illapa_declarative_actor`, `illapa_has_site_role`, `illapa_media_state_action`) y `illapa_attestation_context()` (devuelve el nonce de instancia y la transacción, no secretos).

## Comandos de Payload y privilegios

| Comando | Rol |
| --- | --- |
| `payload migrate`, `migrate:down/fresh/reset/refresh` | `illapa_owner` (los `down` además exigen la base desechable atestiguada) |
| `pnpm --filter @illapa/cms start`, REST, panel, Local API | `illapa_app` |
| `db:preflight`, `migrate:status`, `taxonomy:adoption:preflight` | Cualquiera de los dos (solo leen) |
| `admin:provision` | `illapa_app` con la clave de atestación (inserta en `users`) |
| `scripts/reconcile-media.ts` | `illapa_app` |
| `attestation:key` (instalar; retirar con `ILLAPA_ATTESTATION_RETIRE_KEY_ID`) | `illapa_owner` |
| `generate:types`, `generate:importmap`, `build` | Sin conexión de escritura |

Ningún comando de la aplicación en ejecución emite DDL (`push: false`; no hay `prodMigrations`).

## Runbook

Usar siempre PostgreSQL 17, psql 15+ y una sesión de administrador del clúster. Contraseñas aleatorias (hex) en variables de entorno de esa sesión, nunca en Git, argumentos o tickets. Durante la provisión, el servidor no debe registrar sentencias (`log_statement` distinto de `ddl`/`all`): `ALTER ROLE … PASSWORD` viaja como texto hasta que PostgreSQL lo convierte en SCRAM.

### Instalación limpia

1. Crear la base vacía (`createdb`).
2. `ILLAPA_DB_OWNER_PASSWORD=… ILLAPA_DB_APP_PASSWORD=… ILLAPA_DB_READONLY_PASSWORD=… psql "<admin>/<base>" -v ON_ERROR_STOP=1 -f infrastructure/database/roles.sql`. Indica que el esquema aún no está migrado.
3. `DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms db:preflight && DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms migrate`. La última migración aplica la matriz.
4. Generar la clave (`openssl rand -hex 32`) y un id corto; guardarlos solo en el gestor de secretos del CMS. `DATABASE_URL=<illapa_owner> ILLAPA_ATTESTATION_KEY_ID=… ILLAPA_ATTESTATION_KEY=… pnpm --filter @illapa/cms attestation:key`.
5. Arrancar el CMS con `DATABASE_URL=<illapa_app>` y el mismo par `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY`. Aprovisionar el primer administrador con la misma URL y el mismo par (sin él la provisión responde 503).

### Actualización de una base existente (propiedad de otro usuario, p. ej. el superusuario de la imagen)

1. Ventana de mantenimiento: detener el CMS; respaldo restaurado y verificado (TER-33).
2. Ensayar en un clon restaurado los pasos 3–5 y las suites de integración.
3. Ejecutar `roles.sql` con las tres contraseñas: crea los roles y transfiere la base y todos los objetos de `public` a `illapa_owner`.
4. `DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms migrate` aplica `20261127_100001_db_authority` y `20261202_120000_identity_attestation` (aditivas: no revalidan filas existentes) y la matriz. Desde la segunda, el CMS sin clave instalada no puede iniciar sesiones: los pasos 5 y 6 van seguidos.
5. Instalar la clave de atestación (paso 4 de la instalación limpia).
6. Cambiar el `DATABASE_URL` del CMS a `illapa_app`, añadir la clave a su entorno, arrancar y comprobar inicio de sesión, flujo editorial, medios y lectura pública. Retirar el uso de la cuenta anterior por la aplicación y rotar su contraseña.

Comprobaciones: `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner <> 'illapa_owner'::regrole` = 0; `SELECT has_table_privilege('illapa_app','editorial_events','UPDATE')` = false; `SELECT rolsuper, rolcreaterole FROM pg_roles WHERE rolname LIKE 'illapa\_%'` todo falso.

### Después de cada migración nueva

Una migración que cree tablas debe terminar con `SELECT illapa_apply_privileges();` y, si la tabla es evidencia o gobierno, añadir su restricción a esa función. Los privilegios por defecto del propietario dan DML completo a `illapa_app` y `SELECT` a `illapa_readonly` sobre tablas nuevas: lo crítico debe declararse explícitamente.

### Rotación

Contraseñas: ejecutar de nuevo `roles.sql` con **solo** la variable del rol a rotar (las demás sin definir no cambian). Actualizar el secreto del entorno correspondiente y reiniciar el proceso. Las conexiones abiertas siguen autenticadas hasta cerrarse: reiniciar el CMS (o `pg_terminate_backend` de las sesiones de ese rol). La rotación sin corte requeriría dos roles de login por función (pendiente).

Clave de atestación (sin corte; la misma clave firma decisiones e identidad, así que un error aquí impide además iniciar sesión): 1) instalar un id nuevo con su clave (`attestation:key` como propietario; la anterior sigue activa); 2) desplegar el CMS con el par nuevo y esperar a que no quede ninguna instancia con el anterior; 3) `ILLAPA_ATTESTATION_RETIRE_KEY_ID=<id anterior> pnpm --filter @illapa/cms attestation:key` como propietario, con el par **vigente** del CMS en `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY` (la orden lo exige y se niega a retirar ese id; `payload run` descarta los argumentos: no existe `--retire`) y comprobar que el mensaje dice `retired` para ese id. Un id queda ligado a su secreto: reutilizarlo con otro secreto falla. Ante sospecha de compromiso, instalar de inmediato un par nuevo y retirar el comprometido usando el nuevo como vigente (las escrituras de instancias con la clave retirada fallarán hasta el despliegue). La provisión envía la clave como parámetro: no habilitar `log_statement=all` ni registros de parámetros durante la operación.

### Respaldo y restauración

- Respaldo: `DATABASE_URL=<illapa_readonly> node tools/ops/backup.mjs …` (TER-33).
- El respaldo excluye el esquema `illapa_vault` (`--exclude-schema=illapa_vault`): no contiene la clave de atestación.
- Restauración: `DESTINATION_DATABASE_URL=<illapa_owner>` en una base nueva; `verify-restore.mjs` restaura con `--no-owner --no-privileges` y después ejecuta `illapa_apply_privileges()`, que recrea un vault vacío con un nonce de instancia nuevo. En una restauración manual con `pg_restore`, ejecutar después `roles.sql` (sin contraseñas) para reaplicar propiedad y matriz. Después, en ambos casos, instalar la clave (`attestation:key`): hasta entonces la base rechaza toda decisión y toda escritura de identidad del rol runtime (cierre: nadie, tampoco un administrador, puede iniciar sesión). `pg_restore` carga los datos antes de crear los triggers, por lo que la restauración no pasa por las defensas de escritura.

### Reversión

- Operativa: volver a apuntar el CMS a la cuenta anterior es posible mientras exista, pero devuelve la aplicación a un rol propietario; preferir corregir hacia adelante.
- Esquema: el `down` de `20261202_120000_identity_attestation` retira solo sus triggers y su función (sin cambios de privilegios); debe revertirse antes que la de autoridad, cuyas funciones usa. El `down` de `20261127_100001_db_authority` restaura las funciones TER-8/TER-44 anteriores, los `DEFAULT` de los identificadores, retira las defensas, el vault y el registro de atestaciones, y devuelve a la vez los privilegios del contrato anterior (DML completo y secuencias para `illapa_app`, `EXECUTE` por defecto de las funciones restantes), de modo que el rol runtime sigue operativo; como los demás `down`, solo en una base desechable atestiguada. El ensayo `.github/scripts/authority-down-up.sh` revierte la cadena de autoridad en lotes separados. En el esquema anterior comprueba altas de cuenta y membresía mediante SQL como `illapa_app` y conserva la auditoría al volver a migrar. En el esquema actualizado comprueba concesiones convertidas, flujo declarativo y publicación con ruta mediante el CMS como `illapa_app`. No borra roles: `DROP ROLE` requiere reasignar propiedad (`REASSIGN OWNED BY illapa_owner TO <otro>` y `DROP OWNED BY illapa_app, illapa_readonly`) en cada base del clúster.

### Compose local y CI

`infra/local/cms`: el servicio `postgres` crea los roles en el primer arranque (`initdb`), un servicio `migrate` usa `illapa_owner` y además instala la clave, y el servicio `cms` solo recibe `illapa_app` y la clave. Ver su README. En CI, `declarative-integration` provisiona los roles, migra e instala la clave como propietario, ejecuta el servidor y las suites `test:declarative` y `test:security` (incluida la cadena de identidad) como `illapa_app` (el propietario solo para manipular fixtures, en su propia conexión `CMS_TEST_OWNER_DATABASE_URL`) y el ensayo `down/up`. Los jobs `verify`, `content-integration`, `editorial-integration` y `composed-policy-integration` aún usan el superusuario de la imagen (exento de atestación como propietario), con la clave en el entorno del CMS; su migración es trabajo pendiente (ver límites). Las suites que necesitan fabricar estados ya revisados (medios publicados o retirados, una ronda heredada) lo hacen explícitamente como propietario: `test/owner-fixture.ts` desactiva los triggers de autoridad de medios dentro de una transacción, y los ensayos de migración registran el envío antes de la aprobación o revierten antes la migración de autoridad.

Las comprobaciones de identidad y separación de funciones para TER-45 y TER-44 se detallan en [Identidad y separación de funciones](IDENTITY_AUTHORITY.md).

## Último administrador

`illapa_protect_authority` (BEFORE UPDATE/DELETE en `users`, serializado por `illapa_authority_guard`) protege al último administrador **recuperable**: rol `administrator` sin bloqueo o con un bloqueo que termina dentro de la ventana de 15 minutos, **también si está bloqueado en este momento** (P1-3). No se puede eliminar, degradar, bloquear más allá de la ventana ni prolongar un bloqueo vigente; un bloqueo vigente sí puede mantenerse o acortarse. El bloqueo automático por intentos de acceso (5 intentos, 10 minutos, `Users.ts`) sigue aplicándose también al último administrador: impedirlo desactivaría la protección contra fuerza bruta. La aplicación repite la regla bajo el mismo guard y responde 409. La provisión inicial (inserción en una tabla vacía) no se ve afectada.

## Límites conocidos

- La credencial runtime puede leer hashes, sales e identificadores de sesión (ver «Qué sigue pudiendo hacer», 1).
- La atestación de identidad cubre la transacción, no cada fila: un fallo del propio CMS dentro de una transacción atestada no está limitado por ella (sí por los triggers de autoridad).
- Un administrador puede quedar bloqueado repetidamente en ventanas de 10 minutos por intentos de acceso reales al CMS; no puede quedar bloqueado más allá de la ventana.
- Archivar un sitio, cambiar nombre, mercado o idioma principal no exige atestación (ocultan o cambian presentación; no publican nada no aprobado).
- `apps/api` (TER-32) usa su propia base `INQUIRY_DATABASE_URL` con un único rol que migra y ejecuta; su separación es la misma propuesta (fuera del alcance de esta unidad: ver ADR-005).
- Los jobs `verify`, `content-integration`, `editorial-integration` y `composed-policy-integration` no se ejecutan aún con el rol runtime: sus suites fabrican estados directamente con SQL (inserciones de eventos, reservas y retiradas, cambios de estado de sitio y `DISABLE TRIGGER`) por la misma conexión que la aplicación; separarlas exige una conexión de propietario para esos fixtures en cada suite.
- No se auditan intentos rechazados ni se alerta.
