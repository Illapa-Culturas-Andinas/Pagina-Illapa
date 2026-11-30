# Roles PostgreSQL del CMS y frontera de confianza (TER-34)

**Estado: propuesto.** Implementado en el candidato `agent/illapa-ter42-db-roles` (sobre PR #27), sin aprobación humana, sin despliegue y sin CI remoto (GitHub Actions bloqueado por facturación). Las afirmaciones de este documento se apoyan en `apps/cms/test/security.integration.ts` y en las suites existentes ejecutadas localmente contra PostgreSQL 17.

Piezas:

- `infrastructure/database/roles.sql`: provisión idempotente de roles (psql 15+).
- Migración `20261127_100001_db_authority`: defensas en la base y la función `illapa_apply_privileges()`, que contiene la matriz de privilegios.
- `apps/cms/src/collections/Users.ts`: protección del último administrador en la aplicación.
- `apps/cms/src/operations/attestation.ts`: firma de la aplicación (atestación) de cada decisión gobernada; `apps/cms/scripts/attestation-key.ts` (`pnpm --filter @illapa/cms attestation:key`) instala, rota o retira la clave en la base.
- `.github/scripts/authority-down-up.sh` y `apps/cms/test/authority-down.integration.ts`: `migrate:down/up` de la migración de autoridad con el rol runtime operativo en ambos estados.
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

### Qué sigue pudiendo hacer quien robe solo `illapa_app` (sin el proceso del CMS)

Sin ocultar el límite:

> **Hallazgo P1 abierto.** La revisión independiente de la segunda ronda (sobre `f76a6e8`) reprodujo la vía 1 completa con solo `illapa_app`: creó cuentas y membresías por SQL, inició sesión, publicó a través del CMS y leyó el contenido de forma anónima. La califica como incumplimiento del requisito «la cuenta runtime no puede fabricar publicaciones», no como límite aceptable. No está corregido ni aceptado: requiere una decisión humana y una unidad nueva (atestar o separar con otra credencial las escrituras de identidad, recuperación, sesiones y membresías, con una prueba de esa cadena).

1. **Tomar identidades.** `users` es escribible: puede cambiar el hash y la sal de la contraseña de una persona real (Payload usa PBKDF2 sin secreto de servidor), crear cuentas o promoverlas a administrador, poner un token de restablecimiento y conceder membresías nombrando a un administrador real. Después puede iniciar sesión **a través del CMS** y decidir con esas cuentas por el flujo autorizado; las decisiones quedarán atestadas por el CMS y atribuidas a esas cuentas. Hacen falta tantas cuentas como roles exija la política (editor, revisores, publicador). No es fabricación por SQL, pero es la vía residual más importante: la mitigación es proteger la credencial, alertar sobre cambios de credenciales y roles, y, como decisión pendiente, atestar también las escrituras de identidad o separar la autenticación en otra credencial.
2. **Escribir borradores** en tablas nativas y en `declarative_entries` (suplantando a un editor). No pueden avanzar en el flujo sin decisiones atestadas, pero un revisor desatento podría aprobarlos si se presentan como trabajo legítimo.
3. **Leer todos los datos** (correos, hashes, sesiones, borradores, datos privados de registros).
4. **Ocultar o degradar (denegación de servicio):** archivar un sitio, alterar versiones nativas o instantáneas para que la lectura falle cerrada (503), borrar reservas no publicadas, bloquear cuentas (el último administrador solo dentro de la ventana de bloqueo, que puede renovar al terminar cada ventana), cambiar nombre o idioma principal de un sitio (el idioma principal elige entre traducciones ya revisadas de los medios).
5. Gestionar políticas y delegaciones nombrando a un administrador o delegado real (afecta a envíos futuros, no fabrica revisiones).
6. Elevar a otro rol o cambiar el esquema: no.

Mitigación operativa: la credencial `illapa_app` y la clave de atestación solo en el entorno del CMS, en secretos distintos; sin exposición de red de PostgreSQL fuera de la red privada; TLS; rotación (abajo); revisión de la auditoría por personas cuyo nombre aparece en ella.

## Matriz rol × tabla

`illapa_owner` es propietario de todo. `illapa_readonly`: `SELECT` en todas las tablas, vistas y secuencias (incluye datos personales y hashes: es tan sensible como un respaldo). `illapa_app`: sin `TRUNCATE`, `REFERENCES` ni `TRIGGER` en ninguna tabla, y:

| Tablas | SELECT | INSERT | UPDATE | DELETE | Defensa adicional |
| --- | --- | --- | --- | --- | --- |
| `editorial_events` | ✓ | ✓ | — | — | Autoridad del libro, atestación, orden asignado, guard, inmutable |
| `editorial_revisions` | ✓ | ✓ | — | — | Editor vigente; instantánea declarativa; atestación |
| `editorial_resources` | ✓ | ✓ | ✓ | — | Solo revisiones registradas, sitio estable |
| `declarative_events`, `membership_events` | ✓ | — | — | — | Escritos por triggers `SECURITY DEFINER` |
| `declarative_definitions(_attributes)`, `editorial_policies`, `policy_delegations` | ✓ | ✓ | — | — | Triggers de autoridad e inmutables |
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
| `users` | ✓ | ✓ | ✓ | ✓ | Último administrador; guard |
| `site_memberships` | ✓ | ✓ | ✓ | ✓ | Administrador atestiguado distinto, inmutables, auditadas |
| Resto (contenido nativo, taxonomías, sesiones, preferencias, bloqueos de documentos) | ✓ | ✓ | ✓ | ✓ | Las de cada colección |

Base de datos: `CONNECT` solo para los tres roles (revocado a `PUBLIC`, junto con `TEMP`); esquema `public`: `USAGE` para `illapa_app` e `illapa_readonly`, `CREATE` solo para el propietario. Esquema `illapa_vault`: solo el propietario (ni `illapa_app` ni `illapa_readonly`).

### Funciones

| Función | Modo | Motivo |
| --- | --- | --- |
| `illapa_declarative_entry_audit`, `illapa_declarative_definition_seal`, `illapa_membership_audit` | `SECURITY DEFINER` (propietario no superusuario) | Escriben auditoría que `illapa_app` no puede insertar |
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
| `admin:provision` | `illapa_app` (inserta en `users`) |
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
5. Arrancar el CMS con `DATABASE_URL=<illapa_app>` y el mismo par `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY`. Aprovisionar el primer administrador con la misma URL.

### Actualización de una base existente (propiedad de otro usuario, p. ej. el superusuario de la imagen)

1. Ventana de mantenimiento: detener el CMS; respaldo restaurado y verificado (TER-33).
2. Ensayar en un clon restaurado los pasos 3–5 y las suites de integración.
3. Ejecutar `roles.sql` con las tres contraseñas: crea los roles y transfiere la base y todos los objetos de `public` a `illapa_owner`.
4. `DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms migrate` aplica `20261127_100001_db_authority` (aditiva: no revalida filas existentes) y la matriz.
5. Instalar la clave de atestación (paso 4 de la instalación limpia).
6. Cambiar el `DATABASE_URL` del CMS a `illapa_app`, añadir la clave a su entorno, arrancar y comprobar inicio de sesión, flujo editorial, medios y lectura pública. Retirar el uso de la cuenta anterior por la aplicación y rotar su contraseña.

Comprobaciones: `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner <> 'illapa_owner'::regrole` = 0; `SELECT has_table_privilege('illapa_app','editorial_events','UPDATE')` = false; `SELECT rolsuper, rolcreaterole FROM pg_roles WHERE rolname LIKE 'illapa\_%'` todo falso.

### Después de cada migración nueva

Una migración que cree tablas debe terminar con `SELECT illapa_apply_privileges();` y, si la tabla es evidencia o gobierno, añadir su restricción a esa función. Los privilegios por defecto del propietario dan DML completo a `illapa_app` y `SELECT` a `illapa_readonly` sobre tablas nuevas: lo crítico debe declararse explícitamente.

### Rotación

Contraseñas: ejecutar de nuevo `roles.sql` con **solo** la variable del rol a rotar (las demás sin definir no cambian). Actualizar el secreto del entorno correspondiente y reiniciar el proceso. Las conexiones abiertas siguen autenticadas hasta cerrarse: reiniciar el CMS (o `pg_terminate_backend` de las sesiones de ese rol). La rotación sin corte requeriría dos roles de login por función (pendiente).

Clave de atestación (sin corte): 1) instalar un id nuevo con su clave (`attestation:key` como propietario; la anterior sigue activa); 2) desplegar el CMS con el par nuevo y esperar a que no quede ninguna instancia con el anterior; 3) `ILLAPA_ATTESTATION_RETIRE_KEY_ID=<id anterior> pnpm --filter @illapa/cms attestation:key` como propietario, con el par **vigente** del CMS en `ILLAPA_ATTESTATION_KEY_ID`/`ILLAPA_ATTESTATION_KEY` (la orden lo exige y se niega a retirar ese id; `payload run` descarta los argumentos: no existe `--retire`) y comprobar que el mensaje dice `retired` para ese id. Un id queda ligado a su secreto: reutilizarlo con otro secreto falla. Ante sospecha de compromiso, instalar de inmediato un par nuevo y retirar el comprometido usando el nuevo como vigente (las escrituras de instancias con la clave retirada fallarán hasta el despliegue). La provisión envía la clave como parámetro: no habilitar `log_statement=all` ni registros de parámetros durante la operación.

### Respaldo y restauración

- Respaldo: `DATABASE_URL=<illapa_readonly> node tools/ops/backup.mjs …` (TER-33).
- El respaldo excluye el esquema `illapa_vault` (`--exclude-schema=illapa_vault`): no contiene la clave de atestación.
- Restauración: `DESTINATION_DATABASE_URL=<illapa_owner>` en una base nueva; `verify-restore.mjs` restaura con `--no-owner --no-privileges` y después ejecuta `illapa_apply_privileges()`, que recrea un vault vacío con un nonce de instancia nuevo. En una restauración manual con `pg_restore`, ejecutar después `roles.sql` (sin contraseñas) para reaplicar propiedad y matriz. Después, en ambos casos, instalar la clave (`attestation:key`): hasta entonces la base rechaza toda decisión del rol runtime (cierre). `pg_restore` carga los datos antes de crear los triggers, por lo que la restauración no pasa por las defensas de escritura.

### Reversión

- Operativa: volver a apuntar el CMS a la cuenta anterior es posible mientras exista, pero devuelve la aplicación a un rol propietario; preferir corregir hacia adelante.
- Esquema: el `down` de `20261127_100001_db_authority` restaura las funciones TER-8/TER-44 anteriores, los `DEFAULT` de los identificadores, retira las defensas, el vault y el registro de atestaciones, y devuelve a la vez los privilegios del contrato anterior (DML completo y secuencias para `illapa_app`, `EXECUTE` por defecto de las funciones restantes), de modo que el rol runtime sigue operativo; como los demás `down`, solo en una base desechable atestiguada. Probado por `.github/scripts/authority-down-up.sh`: altas de membresía, flujo declarativo y publicación con ruta como `illapa_app` tras el `down` y de nuevo tras el `up`. No borra roles: `DROP ROLE` requiere reasignar propiedad (`REASSIGN OWNED BY illapa_owner TO <otro>` y `DROP OWNED BY illapa_app, illapa_readonly`) en cada base del clúster.

### Compose local y CI

`infra/local/cms`: el servicio `postgres` crea los roles en el primer arranque (`initdb`), un servicio `migrate` usa `illapa_owner` y además instala la clave, y el servicio `cms` solo recibe `illapa_app` y la clave. Ver su README. En CI, `declarative-integration` provisiona los roles, migra e instala la clave como propietario, ejecuta el servidor y las suites `test:declarative` y `test:security` como `illapa_app` (el propietario solo para manipular fixtures, en su propia conexión `CMS_TEST_OWNER_DATABASE_URL`) y el ensayo `down/up`. Los jobs `verify`, `content-integration`, `editorial-integration` y `composed-policy-integration` aún usan el superusuario de la imagen (exento de atestación como propietario), con la clave en el entorno del CMS; su migración es trabajo pendiente (ver límites). Las suites que necesitan fabricar estados ya revisados (medios publicados o retirados, una ronda heredada) lo hacen explícitamente como propietario: `test/owner-fixture.ts` desactiva los triggers de autoridad de medios dentro de una transacción, y los ensayos de migración registran el envío antes de la aprobación o revierten antes la migración de autoridad.

## Último administrador

`illapa_protect_authority` (BEFORE UPDATE/DELETE en `users`, serializado por `illapa_authority_guard`) protege al último administrador **recuperable**: rol `administrator` sin bloqueo o con un bloqueo que termina dentro de la ventana de 15 minutos, **también si está bloqueado en este momento** (P1-3). No se puede eliminar, degradar, bloquear más allá de la ventana ni prolongar un bloqueo vigente; un bloqueo vigente sí puede mantenerse o acortarse. El bloqueo automático por intentos de acceso (5 intentos, 10 minutos, `Users.ts`) sigue aplicándose también al último administrador: impedirlo desactivaría la protección contra fuerza bruta. La aplicación repite la regla bajo el mismo guard y responde 409. La provisión inicial (inserción en una tabla vacía) no se ve afectada.

## Límites conocidos

- Toma de identidades con la credencial runtime (ver «Qué sigue pudiendo hacer»): `users`, `users_sessions` y `site_memberships` no están atestadas.
- Un administrador puede quedar bloqueado repetidamente en ventanas de 10 minutos por quien tenga la credencial runtime (o por intentos de acceso reales); no puede quedar bloqueado más allá de la ventana.
- Archivar un sitio, cambiar nombre, mercado o idioma principal no exige atestación (ocultan o cambian presentación; no publican nada no aprobado).
- `apps/api` (TER-32) usa su propia base `INQUIRY_DATABASE_URL` con un único rol que migra y ejecuta; su separación es la misma propuesta (fuera del alcance de esta unidad: ver ADR-005).
- Los jobs `verify`, `content-integration`, `editorial-integration` y `composed-policy-integration` no se ejecutan aún con el rol runtime: sus suites fabrican estados directamente con SQL (inserciones de eventos, reservas y retiradas, cambios de estado de sitio y `DISABLE TRIGGER`) por la misma conexión que la aplicación; separarlas exige una conexión de propietario para esos fixtures en cada suite.
- No se auditan intentos rechazados ni se alerta.
