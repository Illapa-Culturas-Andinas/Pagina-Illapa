# ADR-009 — Plantillas globales vinculadas, componentes locales y visibilidad

Estado: **propuesto** (pendiente de aprobación del responsable técnico). Desarrolla la sección «MVP definitivo del CMS» de `AGENTS.md` y amplía ADR-007 (§2.4–2.8) sin sustituirlo. Tareas: TER-46 (plantillas globales vinculadas) y TER-47 (componentes locales, visibilidad y promoción).

Base verificada: rama `agent/illapa-cms-restructure` en `d850b29`. Payload 3.93.0, Next.js 16.3.3, PostgreSQL 17, `push: false`.

## 1. Contexto

ADR-007 dejó `pages` como colección publicable única, con `sections` formadas por componentes del catálogo global y lectura pública v2. Faltaba que el CMS decidiera la **composición** compartida entre páginas y sitios: una plantilla global con estructura publicada, datos propios por página, extensiones locales, visibilidad por instancia y la promoción de un componente local a la plantilla. La restricción central: **los cambios de una plantilla se propagan sin mutar revisiones aprobadas**, y un borrador de plantilla nunca altera una página pública.

## 2. Decisión

### 2.1 Modelo de datos

| Elemento | Dónde vive | Inmutable | Notas |
|---|---|---|---|
| Plantilla (identidad) | Colección Payload `templates` (sin `siteId`) | El documento no se borra (trigger + FK) | El documento es el **borrador de trabajo**: título, descripción, modalidad, componentes |
| Revisión de plantilla | `template_revisions (template_id, revision)` | Sí | Estructura JSON, `structure_hash = sha256(jsonb::text)` comprobado por CHECK, autor y origen (`create`, `edit`, `restore`, `derive`, `promote`) |
| Estado | `template_resources` | Puntero | `draft`, `in-review`, `approved`, `rejected`, `published`; solo avanza con una decisión atestada de esa revisión |
| Decisiones | `template_events` | Sí | `submit/approve/reject/return/publish…`, modo `approved` o `direct` en las publicaciones |
| Publicación | `template_publications (template_id, version)` | Sí | Versiones consecutivas; copia exacta de la revisión; publicador, aprobador (si procede), modo y huella del impacto revisado |
| Componente (slot) | Dentro de la estructura | — | `slotId` (UUID v4, **nunca la posición**), tipo de bloque, `schemaVersion`, nombre, y procedencia opcional `{ page, instance }` |
| Vínculo de página | Campo `pages.template` (relación) | Parte de la revisión de página | Página libre si es nulo |
| Instancia | Cada bloque de `pages.sections` | Parte de la revisión de página | `instanceId` (UUID asignado por el servidor), `slot`, `placement`, `anchor`, `hidden` |
| Registro página ↔ plantilla | `template_page_links (page_id, slot)` | Sigue cada revisión atestada | Datos de impacto: qué ranuras y locales tiene cada revisión `draft`/`published` |
| Promoción | `template_promotions` | Sí | Clave de idempotencia `(template_id, source_page, source_instance)` |

Modalidades: **fija** (la página no añade componentes locales; los existentes quedan inactivos y conservados), **flexible** (admite extensiones locales ancladas) y **página libre** (sin plantilla: compone con sus propias instancias en el orden guardado).

### 2.2 Resolución en lectura

`resolveComposition` (`apps/cms/src/editorial/composition/resolve.ts`) es pura y determinista. Entrada: la **última publicación** de la plantilla vinculada y la **revisión aprobada** de la página. Regla de combinación para una plantilla flexible: todos los locales `start`; por cada componente de la plantilla en su orden, sus locales `before`, la instancia que lo ocupa y sus locales `after`; por último los locales `end`. Dentro de un mismo ancla decide el orden guardado de la página. Los datos se asocian por `slotId`; dos componentes del mismo tipo se distinguen por su identidad.

No se publican, y se informan como incidencias sin borrar datos: instancias ocultas, componentes sin datos en la página (los nuevos llegan así: ocultos y vacíos), datos de un componente retirado (vuelven si se restaura la misma identidad), locales cuyo ancla desapareció (`anchor-missing`), locales en plantilla fija, tipos incompatibles y dos instancias para un mismo componente. Las incidencias bloqueantes con la instancia visible impiden **enviar a revisión y aprobar** la página (409); no impiden publicar una versión ya aprobada, porque la lectura ya es determinista.

### 2.3 Propagación sin mutación

Publicar una plantilla solo inserta una fila en `template_publications`. Ninguna revisión de página se reescribe: la lectura pública v2 obtiene en **la misma instantánea MVCC** la revisión aprobada de la página y la última publicación de su plantilla (`public/read-cache.ts`, `attachCompositions`). La traza queda en el DTO: `composition.page = { id, version }` y `composition.template = { id, version, mode }`. Un borrador de plantilla no es legible por la ruta pública.

### 2.4 Promoción local → global y página libre → plantilla

- **Promover** (`action: 'promote'`): añade al **borrador** de la plantilla destino un componente nuevo con procedencia `{ page, instance }` y registra la promoción. Tras revisión y publicación, la página de origen —si está vinculada a esa plantilla— muestra **su misma instancia** en la posición del componente (sin copia ni duplicado); ninguna otra página puede adoptarla, aunque tenga una instancia con el mismo identificador. Si se promueve a otra plantilla, la instancia local original no cambia. Las demás páginas reciben el componente oculto y vacío. Reintentos (secuenciales o concurrentes) devuelven el mismo componente (`idempotent: true`); la operación es una única transacción bajo el bloqueo de autoridad.
- **Derivar** (`action: 'derive'`): crea una plantilla en borrador con los tipos y el orden de una página libre, nunca sus datos. Sigue el flujo de aprobación; después cualquier sitio la usa con datos propios.

### 2.5 Incompatibilidades e impacto

La identidad de un componente conserva su tipo para siempre (409 al intentar cambiarlo; se retira y se añade otro). Antes de publicar, `templateImpact` recorre todas las revisiones de página vinculadas (borrador y publicada, todos los sitios) y lista páginas/sitios afectados, componentes añadidos y retirados (con las páginas que conservan sus datos), adopciones por promoción, conflictos de ancla, locales que una plantilla fija no publicará e **incompatibilidades** (tipo o versión de esquema no aceptada), que bloquean la publicación. La publicación exige la huella del impacto que el publicador revisó; si cambió (por ejemplo por una edición concurrente de páginas), responde 409.

### 2.6 Autorización y evidencia

- `editorial/templateAuthority.ts` → `requireTemplateAuthority(req, 'manage' | 'publish' | 'promote')`: deniega por defecto y, hasta el catálogo de capacidades, exige administrador global **releído bajo `lockAuthority`** en la transacción de la decisión. Una capacidad de sitio nunca concede autoridad sobre plantillas.
- Separación de funciones: nadie aprueba ni rechaza una revisión que escribió (aplicación y trigger). Publicar una revisión aprobada exige que la última decisión sea esa aprobación y que quien aprobó conserve la autoridad (revocación efectiva). La **publicación directa** (sin revisión) se reserva a la autoridad global y queda registrada como `direct`, sin aprobador ficticio.
- PostgreSQL (`illapa_app`): `illapa_template_evidence_guard` exige actor con autoridad global vigente (`illapa_is_template_authority`), reglas de consecutividad, revisión exacta y aprobación independiente, y la **atestación de aplicación** TER-34 de cada fila (`editorial/composition/attestation.ts`, mismos campos en ambos lados). `template_resources` solo cambia con una decisión atestada de esa revisión; `template_page_links` solo con una revisión o publicación atestada de la página (trigger diferido); revisiones, decisiones, publicaciones y promociones son inmutables; las plantillas no se borran.
- Lectura del catálogo publicado (`GET /api/templates/catalog`): cualquier membresía editorial vigente. La procedencia de un componente solo se muestra para la página que se edita y a quien tiene rol en su sitio.

### 2.7 Contrato público

v2 pasa a `2.1.0`, aditivo: cada componente puede llevar `instance: { id, origin: 'template' | 'local', slotId? }` y la página `composition`. Validación en tiempo de ejecución (`isPublicPageV2`) y OpenAPI generado (`packages/contracts/generate-public-v2.mjs`) aceptan y rechazan lo mismo; el Swagger protegido sirve el mismo archivo. v1 queda congelado: una página con plantilla, instancias ocultas o locales anclados no es representable en v1 (404, como los bloques solo v2), de modo que v1 nunca expone datos ocultos.

Las URL de imagen usan la **posición nativa** de la instancia en la revisión, no su posición efectiva: un cambio de orden en la plantilla no reasigna imágenes.

### 2.8 Caché

No existe caché pública entre solicitudes de contenido: la caché de lectura es por solicitud y las respuestas son `no-store`. Las estructuras publicadas se guardan en una caché de proceso indexada por `plantilla:versión:huella`; como la versión vigente se relee en cada solicitud y las publicaciones son inmutables, una entrada nunca sirve una estructura superada. Publicar una plantilla además desaloja las entradas de esa plantilla (`invalidateTemplateCache`). La prueba de integración lee inmediatamente después de cada publicación.

### 2.9 Huella de contenido v2

`fingerprintAlgorithm = 'illapa-content/2'`: los valores de composición ausentes (`NULL`, `hidden = false`, sin plantilla) no entran en el digest, que es byte a byte el de la versión 1 para cualquier revisión sin composición. Probado con revisiones aprobadas reales anteriores a la migración.

## 3. Alternativas consideradas

| Alternativa | Motivo de descarte |
|---|---|
| A. Copiar la estructura a cada página al publicar la plantilla | Mutación masiva de revisiones aprobadas; contraviene AGENTS.md y destruye la evidencia |
| B. Fijar en cada revisión de página la versión de plantilla | Propagar exigiría reaprobar cada página de cada sitio; contradice «todas adoptan el orden» |
| C. Versiones nativas de Payload como historial de plantillas | Tablas `_v` modificables por el rol de ejecución y sin atestación; se prefieren tablas propias inmutables y atestadas |
| D. Posición como identidad de componente | Reordenar o retirar cambiaría los datos asociados; descartado por el requisito |
| **E. Estructura publicada inmutable + resolución en lectura (elegida)** | Sin mutaciones, trazable, reversible; el coste es una consulta pequeña por lectura de páginas vinculadas |

## 4. Migración y reversión

- `20261205_232030_ter46_templates`: esquema Payload generado (colección `templates`, relación `pages.template`, columnas de instancia en las 28 tablas de bloques; todas nulas o con valor neutro) y evidencia/guardias SQL.
- `20261205_233000_ter47_promotions`: tabla de promociones y su guardia.
- Aditivas, `push: false`. `down` solo en base desechable acreditada (OID y caducidad). Ensayado sobre una base **poblada antes de la migración** (`test/ter46-legacy-seed.ts` + `test/ter46-migration.integration.ts`): las huellas aprobadas verifican, las páginas existentes siguen siendo páginas libres con la misma salida v2 (más los campos aditivos) y v1 idéntico; `down`/`up` en transacción revertida conserva toda la evidencia.

## 5. Seguridad

| Amenaza | Control |
|---|---|
| Un editor de sitio publica o altera una plantilla | Autoridad global releída bajo bloqueo; 403 en REST y Local API; trigger con actor fijado |
| Credencial `illapa_app` robada inserta publicaciones o aprobaciones | Atestación HMAC por fila, consecutividad, aprobación independiente vigente, inmutabilidad |
| Autoaprobación | Rechazo en aplicación y en PostgreSQL |
| Aprobador revocado | Se revalida al publicar (409) |
| Datos ocultos en API, HTML o v1 | La resolución excluye las instancias ocultas antes de proyectar; v1 rechaza la página |
| Copia de datos entre sitios | Los datos solo viven en revisiones de la página; derivar y promover copian estructura, nunca contenido |
| Adopción de una instancia ajena por promoción | La procedencia nombra página e instancia; solo esa página la adopta |
| Publicar sobre un impacto no revisado o cambiado | Huella del impacto obligatoria y recalculada en la transacción |

## 6. Consecuencias, riesgos y pendientes

- Integración pendiente del coordinador: cablear `requireTemplateAuthority` y `illapa_is_template_authority` al catálogo de capacidades (`templates.manage`, `templates.publish`); añadir «Plantillas» (`/admin/plantillas`) a la navegación; incluir las tablas nuevas en `illapa_apply_privileges()` (hoy las migraciones revocan `UPDATE/DELETE` tras llamarla, pero una ejecución posterior de esa función vuelve a concederlos; los triggers siguen bloqueando).
- No hace falta cambiar `editorial/workflow.ts`: el vínculo, las instancias y la visibilidad son campos de la página y entran en su revisión y huella; las comprobaciones se enganchan en `draftInput`, `validateContent`, `authorizeReferences` y `saveReferences`.
- El borrador de trabajo (`templates`, `templates_slots`) no está protegido por triggers; lo que llega a páginas y lectura pública son revisiones y publicaciones atestadas.
- El impacto se evalúa hasta 5 000 revisiones de página vinculadas por plantilla; por encima la publicación se rechaza.
- No se han probado imágenes gobernadas dentro de componentes de plantilla de extremo a extremo.
