# ADR-004 — Contenido declarativo privado: tipos versionados y valores sin DDL en ejecución

Estado: propuesto para revisión. Cubre **una parte de TER-42**: no la completa, no publica contenido y no autoriza despliegues.

## Contexto

Las extensiones editoriales existentes se registran en código y exigen una migración por cada cambio de esquema. TER-42 pide definir tipos y campos desde el panel. Permitir que el panel genere tablas, SQL, JavaScript o hooks convertiría una acción de contenido en ejecución de código o en cambios de esquema sin revisión.

## Decisión

Dos colecciones Payload estables, registradas por el servidor, más un libro de auditoría:

| Colección o tabla | Contenido | Escritura |
| --- | --- | --- |
| `declarative-definitions` | Una fila por **versión** de un tipo: `site`, `key`, `version`, `label`, `attributes` | Solo creación, por un administrador vigente |
| `declarative-entries` | Registro privado: `definition`, `site` derivado, `revision`, `values` (JSONB) | Creación y edición por `editor` del sitio del tipo |
| `declarative_events` (solo SQL) | Actor, sitio, operación, definición, revisión y copia completa | Solo desde triggers; inmutable |

La migración `20261126_041247_ter42_declarative` crea las tablas una vez. Crear o cambiar un tipo después es insertar datos: la aplicación no emite DDL. La prueba integrada compara columnas, índices, relaciones, tipos, funciones y triggers antes y después de operar.

Estas colecciones no usan `editorialCollection`: no aparecen en el Espacio editorial, no tienen estados de revisión ni rutas y no entran en `/public/v1`.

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

Todos admiten `required`. Un tipo tiene de 1 a 30 campos. `key` del tipo: minúsculas con guiones, 48 caracteres. Clave de campo: camelCase, 48 caracteres, sin nombres reservados. Las propiedades desconocidas (`hooks`, `validate`, `sql`, `pattern`, `defaultValue`, `__proto__`, etc.) se rechazan; no se ignoran. No existen expresiones ni patrones definidos por el usuario.

`values` reemplaza el objeto completo: sin coerción, sin `null`, sin claves ajenas; los campos opcionales sin valor se omiten. Límite: 64 KiB de JSON en UTF-8. Las longitudes se miden en unidades UTF-16 en la aplicación y en caracteres en PostgreSQL.

### Versiones y concurrencia

- Las versiones de un tipo son inmutables. El autor indica `version`, que debe ser la última más uno (máximo 1000); un formulario obsoleto recibe 409.
- Una entrada nueva usa la última versión. Una existente conserva su versión y sus reglas, o avanza explícitamente a la última del mismo `key`, validando de nuevo todos sus valores. No retrocede ni cambia de tipo o sitio. No hay migración automática de datos ni comprobación de compatibilidad entre versiones.
- Toda edición envía `values` y la `revision` actual (bloqueo optimista). El panel la reenvía como campo de solo lectura.
- Las escrituras se serializan con el guard de autoridad compartido con TER-8/9 y bloquean la fila del sitio hasta el commit.

### Permisos (deny by default)

| Identidad | Tipos | Entradas |
| --- | --- | --- |
| Anónimo, miembro sin concesión, cuenta bloqueada | Nada | Nada |
| Miembro del sitio (`reviewer`, `publisher`) | Leer los del sitio | Leer las del sitio |
| `editor` del sitio | Leer los del sitio | Leer, crear y editar en el sitio |
| `administrator` sin concesión | Leer todos y crear versiones | Nada |

No hay borrado, duplicado, actualización masiva ni GraphQL. Los sitios `archived` conservan lectura y congelan escrituras; `draft` y `active` permiten escribir. Las escrituras con cabecera `Origin` ajena se rechazan.

La decisión de escritura ocurre en `beforeOperation`, por lo que se aplica a REST, panel y Local API, incluso con `overrideAccess: true`, y exige usuario y transacción. Las lecturas de Local API fuerzan `overrideAccess: false`: el código de servidor debe pasar un usuario autorizado.

### Defensa en PostgreSQL

Los triggers exigen un actor local a la transacción (`illapa.declarative_actor`) y vuelven a comprobar administrador o concesión `editor`, sitio escribible, versión siguiente, última definición del mismo sitio y revisión consecutiva. Una clave foránea compuesta impide mezclar sitios. La base también rechaza claves de campo reservadas y opciones de selección vacías, duplicadas, demasiado largas o más de 50. El trigger diferido exige entre 1 y 30 campos antes de sellar la versión. Definiciones, campos y eventos rechazan `UPDATE`, `DELETE` y `TRUNCATE`; las entradas rechazan `DELETE` y `TRUNCATE`. Los campos quedan sellados al confirmar la versión. Cada escritura confirmada genera su evento; las rechazadas no dejan filas.

## Panel tipado

El panel sigue siendo el de Payload: las vistas de lista y documento de ambas colecciones, su sesión, su botón de guardado y su API REST. Se sustituyen solo los controles que lo necesitaban, con componentes propios en `src/admin/declarative/`, registrados en `src/declarative/collections.ts` y en el `importMap.js` generado. No hay vista nueva, ruta de escritura nueva, migración ni cambio de esquema; `assistant` es un campo `ui` sin columna ni propiedad enviada.

| Dónde | Comportamiento |
| --- | --- |
| Tipo: sitio | Selector con nombre, `siteId` y estado; los sitios archivados no se pueden elegir |
| Tipo: versión | Se propone la siguiente al elegir sitio o clave. No se recalcula al guardar: un formulario obsoleto recibe 409 y conserva lo escrito hasta que el autor vuelva a consultar |
| Tipo: campos | Tipos con nombre en español; al cambiar de tipo se vacían las restricciones que dejan de aplicar. Lista de problemas, vista previa deshabilitada y copia explícita de los campos de la última versión |
| Registro: tipo y versión | `Sitio (siteId) — Nombre · clave · vN`. Uno nuevo solo ofrece últimas versiones de sitios escribibles donde se es `editor`; uno existente, su versión fijada o la última del mismo tipo |
| Registro: valores | Un control por tipo: línea, área de texto, entero, Sí/No/sin valor, fecha y selección. Un control vacío omite la clave |
| Listas | Sitio y versión con nombre, indicando si está superada |

Reglas del formulario:

- La validación del navegador (`src/declarative/form.ts`) ejecuta los mismos analizadores de `schema.ts`. Es orientativa: no bloquea el botón y el servidor decide.
- No hay coerción ni borrado silencioso. Un entero no válido se envía como se escribió y una fecha a medio escribir se envía vacía; el servidor rechaza ambos. Al cambiar de versión, los valores sin campo se muestran y deben descartarse uno a uno; los incompatibles se señalan y se vacían explícitamente.
- Etiquetas, opciones y valores se pintan como texto. No se interpreta HTML, expresiones ni código.
- No se inventan valores por defecto ni datos.

`GET /api/declarative-definitions/catalog` es de solo lectura (`Cache-Control: private, no-store`). Existe porque los miembros no leen `sites`. Devuelve identidad y estado de los sitios con concesión vigente, los roles propios y la última versión de cada tipo de esos sitios; un administrador recibe todos los sitios y tipos, que ya podía leer. Nunca incluye valores. Rechaza anónimos, cuentas bloqueadas, miembros sin concesión y un `Origin` ajeno. El navegador solo comparte peticiones en curso y no conserva respuestas.

## Límites conocidos y pendientes de TER-42

- **Sin workflow independiente.** No hay borrador, envío, revisión, aprobación, publicación ni retirada. Cada guardado es la revisión privada vigente. `reviewer` y `publisher` solo leen.
- **Sin exposición.** No hay proyección pública, contrato para `apps/web`, rutas ni indexación. Activarlos requiere una decisión y pruebas propias.
- **Límites del panel.** El catálogo se limita a 1000 tipos (avisa si trunca) y las listas hacen una consulta de etiqueta por fila. Los mensajes de rechazo del servidor siguen en inglés. Los filtros de lista y las cabeceras de documento usan los controles de Payload. Tras un conflicto de revisión no hay fusión ni comparación: se copia lo propio y se recarga. Una concesión revocada se aplica en la siguiente petición; lo ya pintado permanece en pantalla hasta entonces. Cada versión se sigue guardando completa. Sin integración con el Espacio editorial, sin revisión de accesibilidad con tecnologías de apoyo ni versiones de los componentes propios en otros idiomas.
- **Tipos ausentes:** relaciones, medios, texto enriquecido, decimales, selección múltiple, grupos o listas, localización, unicidad, valores por defecto, búsqueda e índices por campo.
- **Retención.** No se pueden borrar ni archivar tipos o entradas, y la auditoría guarda copias de cada revisión. No almacenar datos personales ni secretos: no hay flujo de supresión. Un sitio con datos declarativos no puede eliminarse.
- **Alcance de la base de datos.** PostgreSQL no valida `values` contra los campos del tipo ni reproduce todas las reglas de formato de etiquetas y texto de la aplicación. Un operador SQL o código de servidor que fije un actor válido aún puede insertar datos que la aplicación rechazaría. El propietario de la base puede desactivar triggers. `payload.db.*` omite los controles de lectura.
- **Operación.** La auditoría solo se consulta por SQL y no registra intentos rechazados. No hay cuotas por sitio, poda ni límites de frecuencia. El guard global añade contención; cualquier cuenta autenticada puede tomarlo brevemente al intentar escribir. Falta medir carga.
- **CI.** Las pruebas unitarias entran en `pnpm test`. `test/panel/declarative.spec.ts` entra en `test:panel` y por tanto en `content-integration`, donde crea sitios, usuarios y registros sintéticos en esa base desechable. `declarative-integration` ejecuta REST, Local API y PostgreSQL en una base desechable con Node 24.22.1. `content-integration` restaura un clon desechable atestiguado, ejecuta `migrate:down` hasta vaciar las migraciones, verifica que tablas y función TER-42 desaparecieron y luego repite `migrate`; su resultado debe comprobarse en el HEAD exacto antes de aceptar esta unidad.

## Verificación

```sh
pnpm --filter @illapa/cms test
# Base desechable vacía illapa_ter42_test, migrada, con build y servidor real:
pnpm --filter @illapa/cms migrate
pnpm --filter @illapa/cms build
PUBLIC_READ_SITE_IDS=ter42-a,ter42-b pnpm --filter @illapa/cms start
CMS_TEST_REST_URL=http://127.0.0.1:3001 pnpm --filter @illapa/cms exec payload run test/declarative.integration.ts
# Panel en Chromium, con un administrador de esa base desechable:
CMS_TEST_ADMIN_EMAIL=ter42-admin@example.test CMS_TEST_ADMIN_PASSWORD=ter42-disposable-password-20-plus CMS_TEST_REST_URL=http://127.0.0.1:3001 pnpm --filter @illapa/cms exec playwright test declarative.spec.ts
```

La suite integrada cubre negativos por REST, Local API, adaptador y SQL, carreras de versión y revisión, revocación, bloqueo de cuenta, ciclo del sitio y auditoría. La del panel cubre los seis tipos, dos guardados consecutivos, rechazo del servidor, conflicto de revisión y de versión, adopción de versión, lectura sin escritura, alcance del catálogo, revocación con el formulario abierto y etiquetas con marcado inerte. Nunca ejecutarlas sobre datos reales.

## Despliegue y reversión

La migración es aditiva y no concede permisos. Aplicar con respaldo y ensayo en un clon. Su `down` destruye tipos, valores y auditoría y solo se permite en una base desechable atestiguada (ver `docs/runbooks/POSTGRESQL.md`); en datos persistentes, corregir hacia adelante.

La instantánea `.json` de la migración proviene del generador de Payload; el `.ts` está ajustado a mano (restricciones, triggers y borrado `RESTRICT`). Al integrar otras migraciones paralelas, ordenar `migrations/index.ts` y revisar que el siguiente `migrate:create` no vuelva a proponer tablas existentes.
