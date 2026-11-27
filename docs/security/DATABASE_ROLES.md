# Roles PostgreSQL del CMS y frontera de confianza (TER-34)

**Estado: propuesto.** Implementado en el candidato `agent/illapa-ter42-db-roles` (sobre PR #27), sin aprobación humana, sin despliegue y sin CI remoto (GitHub Actions bloqueado por facturación). Las afirmaciones de este documento se apoyan en `apps/cms/test/security.integration.ts` y en las suites existentes ejecutadas localmente contra PostgreSQL 17.

Piezas:

- `infrastructure/database/roles.sql`: provisión idempotente de roles (psql 15+).
- Migración `20261127_100001_db_authority`: defensas en la base y la función `illapa_apply_privileges()`, que contiene la matriz de privilegios.
- `apps/cms/src/collections/Users.ts`: protección del último administrador en la aplicación.
- Job de CI `declarative-integration`: provisión, migración como propietario y servidor como rol runtime.

## Roles

| Rol | Uso | Atributos | Nunca |
| --- | --- | --- | --- |
| `illapa_owner` | Propietario de la base y de todo el esquema `public`; ejecuta migraciones (DDL) y restauraciones | LOGIN, sin superusuario, CREATEROLE, CREATEDB, replicación ni BYPASSRLS | Credencial de la aplicación en ejecución, del frontend o de `apps/api` |
| `illapa_app` | `DATABASE_URL` del CMS en ejecución (Next/Payload, REST, Local API, scripts de aplicación) | LOGIN, mismos atributos negativos; sin TEMP, sin CREATE en el esquema | Propietario, miembro de otro rol, migrador |
| `illapa_readonly` | `pg_dump` de respaldo y consultas de auditoría | LOGIN, `default_transaction_read_only=on` | Escritura |

Ningún rol es miembro de otro; el script falla si detecta esa membresía. El superusuario del clúster (por ejemplo `illapa` en la imagen Docker) solo ejecuta `roles.sql`.

## Frontera de confianza

**Fuera de la frontera (no restringidos por este diseño):** el superusuario y cualquier administrador de la plataforma PostgreSQL; `illapa_owner`, que puede eliminar o desactivar triggers, reemplazar funciones y cambiar privilegios; quien controle el código desplegado o el proceso del CMS (tiene `DATABASE_URL` y `PAYLOAD_SECRET`); quien tenga los respaldos. Las defensas de esta página no los limitan y no deben presentarse como si lo hicieran.

**Dentro de la frontera:** la credencial `illapa_app` usada sin el resto del servidor (fuga de la cadena de conexión, un cliente SQL con esa credencial, un componente que la reutilice) y los errores de la propia aplicación. La aplicación usa un único rol para todas las personas, así que **la base no autentica personas**: el `actor_id` de un evento, `illapa.actor` y `illapa.declarative_actor` son datos que el llamador declara. La base comprueba que esos datos sean coherentes con el estado de gobierno que ya guarda (membresías vigentes, ciclo del sitio, estados, separación de funciones, política fijada), no quién los declara.

### Qué no puede hacer `illapa_app` (probado con SQL directo)

- DDL: crear, alterar o borrar tablas, funciones, esquemas o triggers; reemplazar funciones de trigger (no es propietario).
- Desactivar defensas: `ALTER TABLE … DISABLE TRIGGER`, `SET session_replication_role = replica` (solo superusuario), `SET ROLE`/`SET SESSION AUTHORIZATION` a otro rol, autoconcederse roles, `ALTER ROLE`.
- Sombrear tablas con objetos temporales: no tiene privilegio TEMP y todas las funciones `illapa_*` fijan `search_path = pg_catalog, public, pg_temp`.
- Reescribir o borrar auditoría: `UPDATE`, `DELETE` y `TRUNCATE` sobre `editorial_events`, `editorial_revisions`, `declarative_events`, `declarative_definitions(_attributes)`, `declarative_exposures`, `editorial_policies`, `policy_delegations`, `membership_events`, `media_events`, `media_withdrawals`, `media_locales`, `route_events` y `payload_migrations` se rechazan por privilegio (42501) y, donde existían, también por trigger. `editorial_resources`, `declarative_entries` y `media` no admiten `DELETE`.
- Escribir directamente instantáneas declarativas o auditoría de membresías: solo las escriben triggers `SECURITY DEFINER` del propietario.
- Fabricar una publicación con filas incoherentes. Un evento `publish` exige: recurso y revisión registrados del mismo sitio; revisión vigente; publicador con membresía vigente y cuenta no bloqueada; sitio `active`; último evento de esa revisión `approve`; el quórum de la política fijada en el envío, con todos los aprobadores todavía revisores (y rol adicional) y distintos del autor; política que permita publicar y, si lo exige, publicador independiente (en declarativos, distinto de cualquier autor del registro). `approve` exige ronda abierta, revisor vigente distinto del autor (en declarativos, de cualquier autor del registro), voto único y rol adicional. `submit` debe fijar la versión de política vigente (no una nula u otra más laxa). `withdraw` y `archive` solo para declarativos, con publicación vigente o sin archivo previo.
- Registrar evidencia falsa: una revisión requiere un editor vigente del sitio y, en declarativos, la instantánea del trigger con el mismo actor; el puntero de trabajo solo puede nombrar una revisión registrada del mismo sitio y autor y no cambia de sitio.
- Publicar medios sin revisión independiente: transiciones cerradas, revisor vigente distinto del autor al aprobar, sitio activo al publicar, y cada cambio de estado debe confirmarse con el evento del actor con el rol correspondiente (comprobación diferida al commit). Retirar exige publicador vigente.
- Dejar el CMS sin administrador activo: degradar, borrar o bloquear más de 15 minutos al último administrador activo se rechaza, también con dos transacciones concurrentes.
- Crear una política no consecutiva, en un sitio archivado, o una delegación a sí mismo o en un sitio archivado.

### Qué sigue pudiendo hacer quien robe `illapa_app`

Sin ocultar el límite:

1. **Suplantar a personas reales con los roles necesarios.** Puede insertar una cadena coherente `submit → approve → publish` nombrando a un editor, revisores y publicador reales y vigentes, y fijar `illapa.declarative_actor`/`illapa.actor` a cualquiera. La prueba lo afirma explícitamente (transacción revertida). La auditoría atribuirá la acción a esas personas.
2. **Escribir contenido arbitrario** en las tablas nativas de Payload (`pages`, `_pages_v`, …) y en `declarative_entries` (suplantando a un editor), y registrar su huella como revisión nueva. La lectura pública recalcula la huella: alterar una versión ya registrada produce 503 (fallo cerrado), pero una versión nueva con huella coherente atraviesa la cadena suplantada del punto 1.
3. **Gestionar identidades y autorizaciones**: crear usuarios, cambiar hashes de contraseña, promover cuentas a administrador, conceder o revocar membresías suplantando a un administrador, crear versiones de política o delegaciones suplantando a un administrador o delegado, bloquear cuentas (no al último administrador), cerrar sesiones.
4. **Leer todos los datos** (correos, hashes, sesiones, borradores, datos privados de registros).
5. **Alterar o borrar datos no auditados** (`route_claims`, `content_links`, reservas de taxonomía, ajustes de sitio, estado del sitio) y provocar denegación de servicio (bloqueos, instantáneas corrompidas que fallan cerradas).
6. Elevar a otro rol: no; cambiar el esquema: no.

Mitigación operativa: la credencial `illapa_app` solo en el entorno del CMS, sin exposición de red de PostgreSQL fuera de la red privada, TLS, rotación (abajo) y revisión de la auditoría por personas cuyo nombre aparece en ella.

### Atestación con secreto de aplicación: evaluada, no implementada

Opción: firmar cada evento con un HMAC (clave separada de `PAYLOAD_SECRET`) encadenado al evento anterior y verificarlo en cada lectura pública. Solo añade protección si se filtra la credencial de base **sin** el secreto: en el compromiso más probable (servidor o variables de entorno) se obtienen ambos. Exige cambiar todos los lectores públicos (`src/public/**`, fuera del alcance de esta unidad), custodiar y rotar otra clave, y decidir qué hacer con la evidencia anterior sin firma. Decisión KISS para esta unidad: no implementarla; queda como decisión humana pendiente, junto con la alternativa de mover escrituras de gobierno a un servicio con credencial propia.

## Matriz rol × tabla

`illapa_owner` es propietario de todo. `illapa_readonly`: `SELECT` en todas las tablas, vistas y secuencias (incluye datos personales y hashes: es tan sensible como un respaldo). `illapa_app`: sin `TRUNCATE`, `REFERENCES` ni `TRIGGER` en ninguna tabla, y:

| Tablas | SELECT | INSERT | UPDATE | DELETE | Defensa adicional |
| --- | --- | --- | --- | --- | --- |
| `editorial_events` | ✓ | ✓ | — | — | Trigger de autoridad del libro, guard, inmutable |
| `editorial_revisions` | ✓ | ✓ | — | — | Editor vigente; instantánea declarativa |
| `editorial_resources` | ✓ | ✓ | ✓ | — | Solo revisiones registradas, sitio estable |
| `declarative_events`, `membership_events` | ✓ | — | — | — | Escritos por triggers `SECURITY DEFINER` |
| `declarative_definitions(_attributes)`, `declarative_exposures`, `editorial_policies`, `policy_delegations` | ✓ | ✓ | — | — | Triggers de autoridad e inmutables |
| `declarative_entries` | ✓ | ✓ | ✓ | — | Actor atestiguado, editor vigente, congelado al archivar |
| `media` | ✓ | ✓ | ✓ | — | Transiciones, revisor independiente, evento diferido |
| `media_events`, `media_withdrawals`, `media_locales`, `route_events` | ✓ | ✓ | — | — | Autoridad (eventos/retiradas) e inmutables |
| `illapa_authority_guard` | ✓ | — | solo `revision` | — | Fila de serialización |
| `payload_migrations` | ✓ | — | — | — | Solo el migrador |
| `users` | ✓ | ✓ | ✓ | ✓ | Último administrador; guard |
| `site_memberships` | ✓ | ✓ | ✓ | ✓ | Administrador atestiguado distinto, inmutables, auditadas |
| Resto (contenido nativo, `sites`, rutas, taxonomías, sesiones, preferencias, bloqueos de documentos) | ✓ | ✓ | ✓ | ✓ | Las de cada colección |

Base de datos: `CONNECT` solo para los tres roles (revocado a `PUBLIC`, junto con `TEMP`); esquema `public`: `USAGE` para `illapa_app` e `illapa_readonly`, `CREATE` solo para el propietario.

### Funciones

| Función | Modo | Motivo |
| --- | --- | --- |
| `illapa_declarative_entry_audit`, `illapa_declarative_definition_seal`, `illapa_membership_audit` | `SECURITY DEFINER` (propietario no superusuario) | Escriben auditoría que `illapa_app` no puede insertar |
| Resto de `illapa_*` (triggers y ayudantes) | Invocador | Solo leen y rechazan |

Todas fijan `search_path = pg_catalog, public, pg_temp` y tienen `EXECUTE` revocado a `PUBLIC` (los triggers se disparan sin ese privilegio). `illapa_app` solo puede ejecutar los ayudantes que llaman sus triggers (`illapa_declarative_actor`, `illapa_has_site_role`, `illapa_media_state_action`); `illapa_apply_privileges` solo el propietario.

## Comandos de Payload y privilegios

| Comando | Rol |
| --- | --- |
| `payload migrate`, `migrate:down/fresh/reset/refresh` | `illapa_owner` (los `down` además exigen la base desechable atestiguada) |
| `pnpm --filter @illapa/cms start`, REST, panel, Local API | `illapa_app` |
| `db:preflight`, `migrate:status`, `taxonomy:adoption:preflight` | Cualquiera de los dos (solo leen) |
| `admin:provision` | `illapa_app` (inserta en `users`) |
| `scripts/reconcile-media.ts` | `illapa_app` |
| `generate:types`, `generate:importmap`, `build` | Sin conexión de escritura |

Ningún comando de la aplicación en ejecución emite DDL (`push: false`; no hay `prodMigrations`).

## Runbook

Usar siempre PostgreSQL 17, psql 15+ y una sesión de administrador del clúster. Contraseñas aleatorias (hex) en variables de entorno de esa sesión, nunca en Git, argumentos o tickets. Durante la provisión, el servidor no debe registrar sentencias (`log_statement` distinto de `ddl`/`all`): `ALTER ROLE … PASSWORD` viaja como texto hasta que PostgreSQL lo convierte en SCRAM.

### Instalación limpia

1. Crear la base vacía (`createdb`).
2. `ILLAPA_DB_OWNER_PASSWORD=… ILLAPA_DB_APP_PASSWORD=… ILLAPA_DB_READONLY_PASSWORD=… psql "<admin>/<base>" -v ON_ERROR_STOP=1 -f infrastructure/database/roles.sql`. Indica que el esquema aún no está migrado.
3. `DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms db:preflight && DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms migrate`. La última migración aplica la matriz.
4. Arrancar el CMS con `DATABASE_URL=<illapa_app>`. Aprovisionar el primer administrador con la misma URL.

### Actualización de una base existente (propiedad de otro usuario, p. ej. el superusuario de la imagen)

1. Ventana de mantenimiento: detener el CMS; respaldo restaurado y verificado (TER-33).
2. Ensayar en un clon restaurado los pasos 3–5 y las suites de integración.
3. Ejecutar `roles.sql` con las tres contraseñas: crea los roles y transfiere la base y todos los objetos de `public` a `illapa_owner`.
4. `DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms migrate` aplica `20261127_100001_db_authority` (aditiva: no revalida filas existentes) y la matriz.
5. Cambiar el `DATABASE_URL` del CMS a `illapa_app`, arrancar y comprobar inicio de sesión, flujo editorial, medios y lectura pública. Retirar el uso de la cuenta anterior por la aplicación y rotar su contraseña.

Comprobaciones: `SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relowner <> 'illapa_owner'::regrole` = 0; `SELECT has_table_privilege('illapa_app','editorial_events','UPDATE')` = false; `SELECT rolsuper, rolcreaterole FROM pg_roles WHERE rolname LIKE 'illapa\_%'` todo falso.

### Después de cada migración nueva

Una migración que cree tablas debe terminar con `SELECT illapa_apply_privileges();` y, si la tabla es evidencia o gobierno, añadir su restricción a esa función. Los privilegios por defecto del propietario dan DML completo a `illapa_app` y `SELECT` a `illapa_readonly` sobre tablas nuevas: lo crítico debe declararse explícitamente.

### Rotación

Ejecutar de nuevo `roles.sql` con **solo** la variable del rol a rotar (las demás sin definir no cambian). Actualizar el secreto del entorno correspondiente y reiniciar el proceso. Las conexiones abiertas siguen autenticadas hasta cerrarse: reiniciar el CMS (o `pg_terminate_backend` de las sesiones de ese rol). La rotación sin corte requeriría dos roles de login por función (pendiente).

### Respaldo y restauración

- Respaldo: `DATABASE_URL=<illapa_readonly> node tools/ops/backup.mjs …` (TER-33).
- Restauración: `DESTINATION_DATABASE_URL=<illapa_owner>` en una base nueva; `verify-restore.mjs` restaura con `--no-owner --no-privileges` y después ejecuta `illapa_apply_privileges()`. En una restauración manual con `pg_restore`, ejecutar después `roles.sql` (sin contraseñas) para reaplicar propiedad y matriz. `pg_restore` carga los datos antes de crear los triggers, por lo que la restauración no pasa por las defensas de escritura.

### Reversión

- Operativa: volver a apuntar el CMS a la cuenta anterior es posible mientras exista, pero devuelve la aplicación a un rol propietario; preferir corregir hacia adelante.
- Esquema: el `down` de `20261127_100001_db_authority` restaura las funciones TER-8/TER-44 anteriores y retira las defensas; como los demás `down`, solo en una base desechable atestiguada. No borra roles ni privilegios: `DROP ROLE` requiere reasignar propiedad (`REASSIGN OWNED BY illapa_owner TO <otro>` y `DROP OWNED BY illapa_app, illapa_readonly`) en cada base del clúster.

### Compose local y CI

`infra/local/cms`: el servicio `postgres` crea los roles en el primer arranque (`initdb`), un servicio `migrate` usa `illapa_owner` y el servicio `cms` solo recibe `illapa_app`. Ver su README. En CI, `declarative-integration` provisiona los roles en el contenedor de servicio, migra como propietario, ejecuta el servidor como `illapa_app` y la suite `security.integration.ts` con Local API como `illapa_app`. Los demás jobs aún usan el superusuario de la imagen; su migración es trabajo pendiente. Las suites que necesitan fabricar estados ya revisados (medios publicados o retirados, una ronda heredada) lo hacen explícitamente como propietario: `test/owner-fixture.ts` desactiva los triggers de autoridad de medios dentro de una transacción, y los ensayos de migración registran el envío antes de la aprobación o revierten antes la migración de autoridad.

## Último administrador

`illapa_protect_authority` (BEFORE UPDATE/DELETE en `users`, serializado por `illapa_authority_guard`) rechaza que el último administrador **activo** se elimine, se degrade o quede bloqueado más de 15 minutos. El bloqueo automático por intentos de acceso (5 intentos, 10 minutos, `Users.ts`) sigue aplicándose también al último administrador: impedirlo desactivaría la protección contra fuerza bruta. La aplicación repite la comprobación bajo el mismo guard y responde 409. La provisión inicial (inserción en una tabla vacía) no se ve afectada.

## Límites conocidos

- Un administrador bloqueado temporalmente por intentos fallidos deja el CMS sin administrador activo durante esa ventana.
- `apps/api` (TER-32) usa su propia base `INQUIRY_DATABASE_URL` con un único rol que migra y ejecuta; su separación es la misma propuesta (fuera del alcance de esta unidad: ver ADR-005).
- Los jobs `verify`, `content-integration` y `editorial-integration` no se ejecutan aún con el rol runtime.
- No se auditan intentos rechazados ni se alerta.
