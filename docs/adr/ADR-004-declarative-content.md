# ADR-004 — Contenido declarativo: tipos versionados, valores sin DDL en ejecución y publicación gobernada

Estado: propuesto para revisión. Cubre **TER-42** en el candidato: tipos y registros privados, flujo editorial, exposición pública explícita, ciclo de vida y lectura pública. No autoriza despliegues, dominios ni indexación. La aceptación y las decisiones de *Pendiente de decisión humana* corresponden al equipo responsable.

## Contexto

Las extensiones editoriales existentes se registran en código y exigen una migración por cada cambio de esquema. TER-42 pide definir tipos y campos desde el panel. Permitir que el panel genere tablas, SQL, JavaScript o hooks convertiría una acción de contenido en ejecución de código o en cambios de esquema sin revisión.

## Alcance code-first (propuesta del 27/11/2026, sin aprobar)

Los tipos declarativos definen **solo datos**: el conjunto cerrado de campos, su validación, su exposición y su publicación. No generan rutas, componentes, lógica ni layouts. `apps/web` decide en código las plantillas y la presentación, y puede ignorar cualquier tipo. El orden de los campos es el orden semántico de los datos, no una composición. El panel comprueba el formulario de datos de una versión y no reproduce páginas del sitio. Se propone que un tipo de campo o un dato público nuevo requiera un consumidor real, revisión de código y cambio versionado del contrato.

## Decisión

Dos colecciones Payload estables, registradas por el servidor, más un libro de auditoría:

| Colección o tabla | Contenido | Escritura |
| --- | --- | --- |
| `declarative-definitions` | Una fila por **versión** de un tipo: `site`, `key`, `version`, `label`, `attributes` | Solo creación, por un administrador vigente |
| `declarative-entries` | Registro privado: `definition`, `site` derivado, `revision`, `values` (JSONB) | Creación y edición por `editor` del sitio del tipo |
| `declarative_events` (solo SQL) | Actor, sitio, operación, definición, revisión y copia completa | Solo desde triggers; inmutable |
| `declarative-exposures` | Decisión `enable`/`disable` sobre **una versión exacta** de un tipo, con motivo, actor y sitio | Solo creación, por una autoridad de gobierno vigente distinta del autor de la versión; inmutable |

La migración `20261126_041247_ter42_declarative` crea las tablas una vez y `20261126_233411_ter42_declarative_publication` añade la publicación. Crear o cambiar un tipo, exponerlo o publicar un registro después es insertar datos: la aplicación no emite DDL. Las pruebas integradas comparan columnas, índices, funciones y triggers antes y después de operar.

Estas colecciones no usan `editorialCollection` (que depende de versiones nativas de Payload) ni aparecen en el Espacio editorial: el flujo se maneja desde el documento del registro. No tienen rutas ni `pathname`; su única lectura pública es `/public/v1/records` y `/public/v1/record`.

### Contrato de campos

Conjunto cerrado en `src/declarative/schema.ts` y en un enum PostgreSQL:

| Tipo | Valor JSON | Restricciones configurables |
| --- | --- | --- |
| `text` | cadena de una línea | `maxLength` 1–500 (200 por defecto) |
| `textarea` | cadena | `maxLength` 1–10000 (2000 por defecto) |
| `integer` | entero | `min`, `max` dentro de ±2147483647 |
| `boolean` | booleano | — |
| `date` | `AAAA-MM-DD` real | — |
| `select` | una opción exacta | `options`: 1–50, una por línea, 80 caracteres |

Todos admiten `required` e `isPublic` (por defecto `false`). Un tipo tiene de 1 a 30 campos. `key` del tipo: minúsculas con guiones, 48 caracteres. Clave de campo: camelCase, 48 caracteres, sin nombres reservados. Las propiedades desconocidas (`hooks`, `validate`, `sql`, `pattern`, `defaultValue`, `__proto__`, etc.) se rechazan; no se ignoran. No existen expresiones ni patrones definidos por el usuario.

`values` reemplaza el objeto completo: sin coerción, sin `null`, sin claves ajenas; los campos opcionales sin valor se omiten. Límite: 64 KiB de JSON en UTF-8. Las longitudes se miden en unidades UTF-16 en la aplicación y en caracteres en PostgreSQL.

### Versiones y concurrencia

- Las versiones de un tipo son inmutables. El autor indica `version`, que debe ser la última más uno (máximo 1000); un formulario obsoleto recibe 409.
- Una entrada nueva usa la última versión. Una existente conserva su versión y sus reglas, o avanza explícitamente a la última del mismo `key`, validando de nuevo todos sus valores. No retrocede ni cambia de tipo o sitio. No hay migración automática de datos ni comprobación de compatibilidad entre versiones.
- Toda edición envía `values` y la `revision` actual (bloqueo optimista). El panel la reenvía como campo de solo lectura.
- Las escrituras se serializan con el guard de autoridad compartido con TER-8/9 y bloquean la fila del sitio hasta el commit.

### Permisos (deny by default)

| Identidad | Tipos | Exposición | Registros | Flujo del registro |
| --- | --- | --- | --- | --- |
| Anónimo, miembro sin concesión, cuenta bloqueada | Nada | Nada | Nada | Nada |
| `editor` del sitio | Leer los del sitio | Leer las del sitio | Leer, crear y editar | `submit`, `return` |
| `reviewer` del sitio | Leer los del sitio | Leer las del sitio | Leer | `approve`, `reject`, nunca sobre un registro del que escribió alguna revisión |
| `publisher` del sitio | Leer los del sitio | Leer las del sitio | Leer | `publish`, `withdraw`, `archive` |
| Delegado de políticas TER-44 del sitio | Leer los del sitio | Decidir en el sitio si no es autor de la versión | Nada | Nada |
| `administrator` sin concesión | Leer todos y crear versiones | Decidir si no es autor de la versión | Nada | Nada |

La administración global no concede ningún rol de sitio ni puede concedérselo (TER-9). No hay borrado, duplicado, actualización masiva ni GraphQL. Los sitios `archived` conservan lectura y congelan escrituras; `draft` y `active` permiten escribir. Las escrituras con cabecera `Origin` ajena se rechazan.

La decisión de escritura ocurre en `beforeOperation`, por lo que se aplica a REST, panel y Local API, incluso con `overrideAccess: true`, y exige usuario y transacción. Las lecturas de Local API fuerzan `overrideAccess: false`: el código de servidor debe pasar un usuario autorizado.

### Defensa en PostgreSQL

Los triggers exigen un actor local a la transacción (`illapa.declarative_actor`) y vuelven a comprobar administrador o concesión `editor`, sitio escribible, versión siguiente, última definición del mismo sitio y revisión consecutiva. Una clave foránea compuesta impide mezclar sitios. La base también rechaza claves de campo reservadas y opciones de selección vacías, duplicadas, demasiado largas o más de 50. El trigger diferido exige entre 1 y 30 campos antes de sellar la versión. Definiciones, campos y eventos rechazan `UPDATE`, `DELETE` y `TRUNCATE`; las entradas rechazan `DELETE` y `TRUNCATE`. Los campos quedan sellados al confirmar la versión. Cada escritura confirmada genera su evento; las rechazadas no dejan filas. Desde la migración de publicación, un registro archivado rechaza `UPDATE` y las decisiones de exposición repiten autoridad, cuatro ojos, mismo sitio y campo público (ver abajo).

## Panel tipado

El panel sigue siendo el de Payload: las vistas de lista y documento de las colecciones, su sesión, su botón de guardado y su API REST. Se sustituyen solo los controles que lo necesitaban, con componentes propios en `src/admin/declarative/`, registrados en `src/declarative/collections.ts`, `src/declarative/exposure.ts` y en el `importMap.js` generado. No hay vista nueva. `assistant` y `workflow` son campos `ui` sin columna ni propiedad enviada; la única ruta de escritura añadida es el comando del flujo.

| Dónde | Comportamiento |
| --- | --- |
| Tipo: sitio | Selector con nombre, `siteId` y estado; los sitios archivados no se pueden elegir |
| Tipo: versión | Se propone la siguiente al elegir sitio o clave. No se recalcula al guardar: un formulario obsoleto recibe 409 y conserva lo escrito hasta que el autor vuelva a consultar |
| Tipo: campos | Tipos con nombre en español; al cambiar de tipo se vacían las restricciones que dejan de aplicar. Lista de problemas, formulario de datos de comprobación (controles deshabilitados, sin datos; no es una vista de página) y copia explícita de los campos de la última versión |
| Registro: tipo y versión | `Sitio (siteId) — Nombre · clave · vN`. Uno nuevo solo ofrece últimas versiones de sitios escribibles donde se es `editor`; uno existente, su versión fijada o la última del mismo tipo |
| Registro: valores | Un control por tipo: línea, área de texto, entero, Sí/No/sin valor, fecha y selección. Un control vacío omite la clave |
| Listas | Sitio y versión con nombre, indicando si está superada |
| Tipo: campo «Público» | Casilla por campo, desmarcada por defecto. El asistente y el formulario de comprobación indican «público si se expone y publica» o «privado» |
| Registro: flujo editorial | Estado y revisión, lectura pública efectiva y su motivo, campos públicos de la versión, roles propios, historial y solo los botones que el servidor considera disponibles. Retirar y archivar piden confirmación. Con cambios sin guardar los botones se desactivan: el flujo actúa sobre la revisión guardada. Tras guardar o actuar se vuelve a consultar |
| Exposición: versión | Selector `Sitio — Nombre · clave · vN · públicos: …` (o «sin campos públicos»); motivo obligatorio; sitio y actor los asigna el servidor |

Reglas del formulario:

- La validación del navegador (`src/declarative/form.ts`) ejecuta los mismos analizadores de `schema.ts`. Es orientativa: no bloquea el botón y el servidor decide.
- No hay coerción ni borrado silencioso. Un entero no válido se envía como se escribió y una fecha a medio escribir se envía vacía; el servidor rechaza ambos. Al cambiar de versión, los valores sin campo se muestran y deben descartarse uno a uno; los incompatibles se señalan y se vacían explícitamente.
- Etiquetas, opciones y valores se pintan como texto. No se interpreta HTML, expresiones ni código.
- No se inventan valores por defecto ni datos.

`GET /api/declarative-definitions/catalog` es de solo lectura (`Cache-Control: private, no-store`). Existe porque los miembros no leen `sites`. Devuelve identidad y estado de los sitios con concesión vigente, los roles propios y la última versión de cada tipo de esos sitios; un administrador recibe todos los sitios y tipos, que ya podía leer. Nunca incluye valores. Rechaza anónimos, cuentas bloqueadas, miembros sin concesión y un `Origin` ajeno. El navegador solo comparte peticiones en curso y no conserva respuestas.

## Publicación editorial: reutilización de TER-9 y TER-44

**Decisión.** Un registro declarativo es un recurso editorial más: usa las tablas `editorial_resources` (estado), `editorial_revisions` (huella de cada revisión) y `editorial_events` (transiciones) con `collection = 'declarative-entries'`, `document_id` = id del registro y `version_id` = su `revision`. Las políticas TER-44 se aplican sin cambios con el modelo `declarative-entries` (`selectedPolicy` al enviar, `checkPolicy` al aprobar y publicar: quórum, rol adicional, solo revisión y publicador independiente). El guard de autoridad, `requireRole`, el bloqueo de fila del sitio y la separación autor/revisor son los mismos.

**Alternativas descartadas.** Reutilizar `editorialCommand` exige versiones nativas de Payload, `_status` y contenido por campos; adaptarlo con una estrategia de contenido habría tocado el núcleo TER-9/10 con riesgo de regresión para los modelos ya publicados. Duplicar tablas y políticas habría creado un segundo flujo con reglas divergentes. `src/declarative/publication.ts` es un comando paralelo pequeño que depende de las abstracciones compartidas (`editorial/authority`, `editorial/policy`) y de reglas puras propias (`src/declarative/lifecycle.ts`, probadas sin base de datos). Queda abierto un refactor posterior del comando editorial con inversión de dependencias sobre un adaptador de contenido.

| Acción | Desde | Resultado | Rol | Notas |
| --- | --- | --- | --- | --- |
| guardar (REST, panel, Local API) | cualquier estado salvo archivado | `draft`, nueva revisión | `editor` | Retira aprobaciones previas, como un `edit` TER-9 |
| `submit` | `draft`, `rejected` | `in-review` | `editor` | Fija la política TER-44 vigente |
| `approve` / `reject` | `in-review` | `approved` (o sigue `in-review` hasta el quórum) / `rejected` | `reviewer` | Nunca quien escribió **alguna** revisión del registro (más estricto que TER-9) |
| `return` | `in-review`, `approved`, `rejected` | `draft` | `editor` | |
| `publish` | `approved` | `published` | `publisher` | Sitio `active`; último evento de esa revisión = `approve`; revisor aún vigente; política cumplida |
| `withdraw` | publicación vigente | `draft` si la revisión publicada es la actual | `publisher` | El evento nombra la revisión retirada |
| `archive` | cualquiera | registro congelado | `publisher` | Irreversible: sin edición ni acciones; retira la lectura pública |

`POST /api/declarative-entries/workflow` recibe `{ action, id, expectedRevision }` (cerrado; la revisión es una precondición optimista). Para Local API: `declarativeCommand(await createLocalReq({ user }, payload), input)`; el comando abre su propia transacción y rechaza una heredada. `GET /api/declarative-entries/workflow?id=` (solo miembros vigentes del sitio, `private, no-store`) devuelve estado, roles propios, publicación vigente, exposición, visibilidad efectiva, historial y acciones orientativas; nunca valores.

**Evidencia.** Cada guardado confirmado añade, en la misma transacción, la revisión con `declarativeFingerprint` (SHA-256 canónico de modelo, sitio, registro, revisión, versión del tipo y valores), calculada sobre la copia inmutable de `declarative_events`. Revisar, publicar y cada lectura pública recalculan la huella desde esa copia y vuelven a validar los valores contra la versión sellada: una discrepancia produce 409 en el flujo y 503 en la lectura. El algoritmo está fijado por un vector de prueba; cambiarlo invalida la evidencia almacenada.

## Exposición pública explícita y gobernada

- Cada campo de una versión es privado salvo `isPublic: true`, fijado al crear la versión (inmutable y sellado en su evento).
- Una versión exacta solo se lee públicamente cuando su **última** decisión en `declarative-exposures` es `enable`. Habilitar exige al menos un campo público y un sitio no archivado; `disable` sigue disponible en sitios archivados. Repetir la decisión vigente da 409.
- Decide un administrador global o el delegado de políticas TER-44 del sitio, **distinto de quien creó la versión** (cuatro ojos). Un trigger con actor atestiguado repite las reglas; la fila es inmutable (`UPDATE`, `DELETE` y `TRUNCATE` rechazados) y conserva actor, motivo y fecha.
- Exponer no publica nada y publicar no expone nada. Un registro aparece solo si (a) la versión de su revisión publicada está expuesta y (b) esa revisión exacta fue aprobada y publicada, sin retirada ni archivo posteriores.

## Lectura pública

`GET /public/v1/records?siteId&type&page&limit` y `GET /public/v1/record?siteId&type&id`: añadida en el contrato 1.1.0 (aditiva; versión vigente 1.1.1), en `packages/contracts/public-declarative-v1.ts`, con OpenAPI 3.1, validador de ejecución y cliente generado. Comparten la base TER-13: `PUBLIC_READ_SITE_IDS`, sitio `active`, consulta cerrada, instantánea `repeatable read` con presupuesto de 8 s (`public/snapshot.ts`), `Cache-Control: private, no-store, max-age=0`, `X-Robots-Tag: noindex, nofollow` y los mismos sobres de error. Un tipo desconocido, privado o retirado da el mismo 404. Cada elemento es `{ id, typeVersion, fields: [{ key, label, type, value }] }`, solo con campos públicos que tienen valor, en el orden de la versión. Etiquetas y valores son texto plano: el consumidor no debe interpretarlos como marcado. El listado ordena por id y sigue la ventana de páginas 1–100 del listado TER-13. `apps/web` no cambia: adoptar estos endpoints es decisión del consumidor.

## Tipos de campo adicionales

No se añade ninguno. Ningún criterio de aceptación lo exige y cada tipo amplía el contrato cerrado, el enum PostgreSQL, la validación, el panel y el contrato público. Candidatos y su riesgo, para decisión posterior: decimal (redondeo y representación), selección múltiple (orden y unicidad), URL (esquemas peligrosos en consumidores) y referencia a un medio gobernado (retirada TER-11 y entrega pública).

## Límites conocidos

- **Panel.** El flujo vive en el documento del registro, no en el Espacio editorial. El bloqueo de documentos de Payload sigue activo: si otra cuenta tiene abierto el registro, el revisor o el publicador ve el aviso de bloqueo (las acciones del flujo funcionan en "View read-only"). El quórum TER-44 solo se ve en el historial. El catálogo se limita a 1000 tipos y el selector de exposición a 500 versiones. Solo los rechazos comunes del servidor se traducen al español. Sin revisión de accesibilidad con tecnologías de apoyo.
- **Rendimiento.** La lectura pública calcula la publicación vigente recorriendo los eventos declarativos del sitio. Falta medir con volumen representativo antes de una exposición amplia.
- **Identificador público.** El `id` es la clave interna secuencial y revela el orden de creación.
- **Retención.** No se borran tipos, decisiones ni registros; archivar congela. La auditoría guarda copias de cada revisión. No almacenar datos personales ni secretos: no hay flujo de supresión. Un sitio con datos declarativos no puede eliminarse.
- **Alcance de la base de datos.** PostgreSQL no valida `values` contra el tipo ni las transiciones del flujo (como en TER-9, `editorial_events` no tiene trigger de autoridad). El propietario de la base puede desactivar triggers; la huella detecta alteraciones de las copias publicadas, pero no las impide. `payload.db.*` omite los controles de lectura.
- **Operación.** La auditoría se consulta por SQL y en el historial del registro; no registra intentos rechazados. Sin cuotas ni límites de frecuencia. El guard global serializa todas las escrituras.

## Propuesta de cambio · TER-34 (propuesta, sin aprobar)

Contexto: la auditoría del 26/11 observó que `editorial_events` no tenía control de autoridad en la base y que la lectura pública confía en el último evento `publish` y su huella, mientras la aplicación se conectaba como propietaria. Propuesta implementada en `20261127_100001_db_authority` y [roles PostgreSQL](../security/DATABASE_ROLES.md):

- La aplicación usa `illapa_app` (sin DDL, sin propiedad, sin `TRUNCATE`; `declarative_events` solo lo escribe el trigger `SECURITY DEFINER`); migraciones y restauraciones, `illapa_owner`.
- `editorial_events` vuelve a derivar el estado de la revisión desde eventos anteriores y exige rol vigente, ciclo del sitio, separación (ningún autor del registro revisa), voto único, quórum y opciones de la política fijada en el envío, publicación vigente para `withdraw` y registro no archivado. `editorial_revisions` exige la instantánea del trigger del mismo actor; `editorial_resources`, una revisión registrada del mismo sitio.
- Sustituye la frase de *Límites conocidos* «PostgreSQL no valida … las transiciones del flujo»: ahora las valida contra los datos de gobierno; sigue sin validar `values` contra el tipo (lo hace la aplicación y cada lectura).
- Ronda 2: cada evento editorial, revisión y decisión de exposición lleva una atestación HMAC del proceso del CMS (`ILLAPA_ATTESTATION_KEY`, ligada a la fila, a la generación de la base y a la transacción) que la base verifica al escribir; la lectura pública no cambia porque solo puede leer decisiones atestadas. El orden de eventos y exposiciones lo asigna la base. Quien robe solo `illapa_app` ya no puede fabricar una publicación suplantando a miembros reales. Propuesta TER-34 posterior (sin aprobar): las escrituras de identidad y autoridad (`users`, sesiones, membresías, delegaciones y políticas) también exigen la atestación del CMS, por transacción, de modo que tampoco puede tomar identidades por SQL y actuar a través del CMS; sigue pudiendo leer hashes de contraseña. El propietario, el superusuario y quien controle el proceso del CMS siguen fuera de la frontera.

Decisiones humanas: aceptar esta frontera y la custodia y rotación de la clave de atestación; aceptar o rechazar la atestación de las escrituras de identidad propuesta (ver [roles PostgreSQL](../security/DATABASE_ROLES.md)).

## Pendiente de decisión humana

1. Aceptar la regla de cuatro ojos para exponer (impide exponer con un único administrador sin delegado).
2. Aceptar que ningún autor de alguna revisión pueda revisar el registro (más estricto que TER-9).
3. Archivo irreversible y reservado a `publisher`: ¿hace falta desarchivar, o que un `editor` archive borradores nunca publicados?
4. Identificador público estable (slug u opaco) en lugar del id interno.
5. Políticas por tipo declarativo en lugar de por modelo `declarative-entries` y sitio.
6. Tipos de campo adicionales (ver arriba) y localización.
7. Adopción del contrato v1 (1.1.x) por `apps/web`, indexación y rutas públicas (no autorizadas aquí).
8. Integración del flujo declarativo en el Espacio editorial.

## Verificación

```sh
pnpm --filter @illapa/cms test            # incluye test/declarative-publication.test.mjs
pnpm openapi:generate && pnpm openapi:validate && pnpm openapi:check
# Base desechable vacía illapa_ter42_test, migrada, con build y servidor real:
pnpm --filter @illapa/cms migrate
pnpm --filter @illapa/cms build
PUBLIC_READ_SITE_IDS=ter42-a,ter42-b pnpm --filter @illapa/cms start
PUBLIC_READ_SITE_IDS=ter42-a,ter42-b CMS_TEST_REST_URL=http://127.0.0.1:3001 pnpm --filter @illapa/cms test:declarative
# Panel en Chromium (content-integration, donde ter10-other está en la lista pública):
CMS_TEST_REST_URL=http://127.0.0.1:3001 pnpm --filter @illapa/cms exec playwright test declarative
```

`test:declarative` ejecuta `declarative.integration.ts` y después `declarative-publication.integration.ts`: autoridad y separación por REST y Local API, carreras de aprobación y publicación, exposición de cuatro ojos (administrador y delegado), defensas SQL, verificación de la huella en cada lectura (alterando una copia con el trigger desactivado), retirada, archivo, quórum y solo revisión TER-44, revocación, bloqueo de cuenta, ciclo del sitio y lista pública. `test/panel/declarative-publication.spec.ts` recorre el panel con cuentas separadas. `content-recovery.sh` ejecuta `declarative-publication-migration.integration.ts` en el clon atestiguado: down y up dentro de una transacción revertida, comprobando que nada queda expuesto ni publicado y que las huellas aprobadas no cambian; después la cadena completa baja y sube. Nunca ejecutar sobre datos reales.

## Despliegue y reversión

Ambas migraciones son aditivas y no conceden permisos. `20261126_233411_ter42_declarative_publication` deja privados todos los campos existentes, no expone ninguna versión, adopta cada registro existente como borrador privado (huella calculada desde su copia de auditoría, sin inventar eventos) y no toca ninguna revisión editorial existente. Su `down` borra decisiones de exposición, evidencia y políticas declarativas, desactivando temporalmente los triggers de inmutabilidad, y restaura el esquema TER-44. Aplicar con respaldo y ensayo en un clon. El `down` de `20261126_041247_ter42_declarative` destruye tipos, valores y auditoría y solo se permite en una base desechable atestiguada (ver `docs/runbooks/POSTGRESQL.md`); en datos persistentes, corregir hacia adelante.

La instantánea `.json` de la migración proviene del generador de Payload; el `.ts` está ajustado a mano (restricciones, triggers y borrado `RESTRICT`). Al integrar otras migraciones paralelas, ordenar `migrations/index.ts` y revisar que el siguiente `migrate:create` no vuelva a proponer tablas existentes.
