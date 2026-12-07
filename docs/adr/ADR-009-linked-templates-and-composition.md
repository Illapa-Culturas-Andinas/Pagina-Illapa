# ADR-009 — Plantillas globales vinculadas, componentes locales y visibilidad

Estado: **decisión funcional vigente** por el mandato del responsable técnico del 5–6 de diciembre de 2026; aceptación técnica pendiente sobre el candidato consolidado. Desarrolla [MVP-SPEC](../content-model/MVP-SPEC.md) y ADR-007 (§2.4–2.8). Tareas: TER-46 (plantillas vinculadas) y TER-47 (componentes locales, visibilidad y promoción).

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
| Registro página ↔ plantilla | `template_page_links (page_id, slot)` | Sigue cada revisión atestada | Versión nativa (`version_id`) y composición de cada revisión `draft`/`published` (instancias en orden con los valores que lee el emparejamiento); PostgreSQL la recalcula desde esa versión |
| Promoción | `template_promotions` | Sí | Clave de idempotencia `(template_id, source_page, source_instance)` |

Modalidades: **fija** (la página no añade componentes locales; los existentes quedan inactivos y conservados), **flexible** (admite extensiones locales ancladas) y **página libre** (sin plantilla: compone con sus propias instancias en el orden guardado).

### 2.2 Resolución en lectura

`resolveComposition` (`apps/cms/src/editorial/composition/resolve.ts`) es pura y determinista, y es el **único emparejamiento** de instancias y componentes: lo usan la lectura pública, el flujo de páginas, el impacto y el editor. Un componente se ocupa primero por la instancia que lo nombra (`slot`) y, solo en su página de origen, por la instancia de su procedencia; la ocupación explícita prevalece y una instancia ocupa como máximo un componente (`duplicate-source` si una estructura corrupta repitiera procedencia). La compatibilidad (`fitsSlot`) exige el mismo tipo y versiones de esquema aceptadas por el catálogo. Entrada: la **última publicación** de la plantilla vinculada y la **revisión aprobada** de la página. Regla de combinación para una plantilla flexible: todos los locales `start`; por cada componente de la plantilla en su orden, sus locales `before`, la instancia que lo ocupa y sus locales `after`; por último los locales `end`. Dentro de un mismo ancla decide el orden guardado de la página. Los datos se asocian por `slotId`; dos componentes del mismo tipo se distinguen por su identidad.

No se publican, y se informan como incidencias sin borrar datos: instancias ocultas, componentes sin datos en la página (los nuevos llegan así: ocultos y vacíos), datos de un componente retirado (vuelven si se restaura la misma identidad), locales cuyo ancla desapareció (`anchor-missing`), locales en plantilla fija, tipos incompatibles y dos instancias para un mismo componente. Las incidencias bloqueantes con la instancia visible impiden **enviar a revisión y aprobar** la página (409); no impiden publicar una versión ya aprobada, porque la lectura ya es determinista.

### 2.3 Propagación sin mutación

Publicar una plantilla solo inserta una fila en `template_publications`. Ninguna revisión de página se reescribe: la lectura pública v2 obtiene en **la misma instantánea MVCC** la revisión aprobada de la página y la última publicación de su plantilla (`public/read-cache.ts`, `attachCompositions`). La traza queda en el DTO: `composition.page = { id, version }` y `composition.template = { id, version, mode }`. Un borrador de plantilla no es legible por la ruta pública.

### 2.4 Promoción local → global y página libre → plantilla

- **Promover** (`action: 'promote'`): añade al **borrador** de la plantilla destino un componente nuevo con procedencia `{ page, instance }` y registra la promoción. Tras revisión y publicación, la página de origen —si está vinculada a esa plantilla— muestra **su misma instancia** en la posición del componente (sin copia ni duplicado); ninguna otra página puede adoptarla, aunque tenga una instancia con el mismo identificador. Si se promueve a otra plantilla, la instancia local original no cambia. Las demás páginas reciben el componente oculto y vacío. La operación es una única transacción bajo el bloqueo de autoridad y lee la página en su versión atestada con la huella verificada.
- **Una identidad por instancia y plantilla**: si la instancia ya es origen de un componente de la plantilla (promovido o derivado), la respuesta sigue el estado efectivo de ese componente: presente en el borrador → el mismo (`idempotent: true`); retirado del borrador → vuelve con la **misma identidad** en un borrador nuevo, con impacto nuevo (`resumed: true`). Una instancia que ya ocupa un componente de la plantilla vinculada a su página (explícitamente o por procedencia) no es local y se rechaza (409).
- **Revisión de promociones**: una revisión que incorpora una promoción pendiente (promovida y en ninguna publicación) solo se publica con aprobación independiente vigente, de alguien distinto de quien la preparó; nunca con publicación directa (comando, PostgreSQL y UI).
- **Derivar** (`action: 'derive'`): crea una plantilla en borrador con los tipos y el orden de una página libre, nunca sus datos. Sigue el flujo de aprobación; después cualquier sitio la usa con datos propios.

### 2.5 Incompatibilidades e impacto

La identidad de un componente conserva su tipo y su procedencia para siempre (409 al intentar cambiarlo; se retira y se añade otro). La identidad de una **instancia** también conserva su tipo: el servidor la asigna y una revisión posterior solo puede mantenerla en un componente del mismo tipo que la revisión de trabajo anterior; una identidad que salió de la página no vuelve. Antes de publicar, `templateImpact` resuelve cada revisión de página vinculada (borrador y publicada, todos los sitios) con `resolveComposition` contra la estructura vigente y la candidata, y lista páginas/sitios afectados, componentes añadidos y retirados (con las páginas que conservan sus datos), adopciones por procedencia, conflictos de ancla, locales que una plantilla fija no publicará e **incompatibilidades**: conflictos que la candidata introduce en una instancia (tipo o versión no compatible, doble ocupación de un componente) y que la harían desaparecer; bloquean la publicación. Si el impacto no puede evaluarse (más de 5 000 revisiones), el editor y su historial siguen disponibles y solo la publicación queda bloqueada. La publicación exige la huella del impacto que el publicador revisó; si cambió (por ejemplo por una edición concurrente de páginas), responde 409.

### 2.6 Autorización y evidencia

- `editorial/templateAuthority.ts` → `requireTemplateAuthority(req, 'manage' | 'review' | 'publish' | 'promote')` (`review` para aprobar, rechazar y devolver): deniega por defecto y, hasta el catálogo de capacidades, exige administrador global **releído bajo `lockAuthority`** en la transacción de la decisión. Una capacidad de sitio nunca concede autoridad sobre plantillas.
- Separación de funciones: nadie aprueba ni rechaza una revisión que escribió (aplicación y trigger). Publicar una revisión aprobada exige que la última decisión sea esa aprobación y que quien aprobó conserve la autoridad (revocación efectiva). La **publicación directa** (sin revisión) se reserva a la autoridad global y queda registrada como `direct`, sin aprobador ficticio.
- PostgreSQL (`illapa_app`): `illapa_template_evidence_guard` exige actor con autoridad global vigente (`illapa_is_template_authority`), la **atestación de aplicación** TER-34 de cada fila sobre todos los campos que afirma (título y descripción de la revisión, detalle de la decisión, título de la publicación, versión de origen y revisión de la promoción; `editorial/composition/attestation.ts`, mismos campos en ambos lados) y, aun con atestación válida, las reglas del comando: máquina de estados (envío del borrador vigente, aprobar/rechazar solo tras un envío en revisión, publicar la revisión vigente y aprobada salvo directa), publicación = revisión exacta con su título = decisión atestada con el mismo publicador, modo, versión e impacto, promoción pendiente solo aprobada por otra persona, procedencia única en todo el historial y nueva solo por derivación o promoción registrada, promoción desde una instancia local de la revisión vigente atestada de una página del sitio. `template_page_links` queda ligado a la versión nativa atestada en la transacción (página, versión, sitio), su plantilla y la composición recalculada por `illapa_page_version_usage`. `template_resources` solo cambia con una decisión atestada de esa revisión; `template_page_links` solo con una revisión o publicación atestada de la página (trigger diferido); revisiones, decisiones, publicaciones y promociones son inmutables; las plantillas no se borran.
- Lectura del catálogo publicado (`GET /api/templates/catalog`): cualquier membresía editorial vigente. La procedencia de un componente solo se muestra para la página que se edita y a quien tiene rol en su sitio.

### 2.7 Contrato público

v2 pasa a `2.1.0`, aditivo: cada componente puede llevar `instance: { id, origin: 'template' | 'local', slotId? }` y la página `composition`. Validación en tiempo de ejecución (`isPublicPageV2`) y OpenAPI generado (`packages/contracts/generate-public-v2.mjs`) aceptan y rechazan lo mismo; el Swagger protegido sirve el mismo archivo. v1 queda congelado: una página con plantilla, instancias ocultas o locales anclados no es representable en v1 (404, como los bloques solo v2), de modo que v1 nunca expone datos ocultos.

Las URL de imagen usan la **posición nativa** de la instancia en la revisión, no su posición efectiva: un cambio de orden en la plantilla no reasigna imágenes.

### 2.8 Caché

No existe caché pública entre solicitudes de contenido: la caché de lectura es por solicitud y las respuestas son `no-store`. Las estructuras publicadas se guardan en una caché de proceso indexada por `plantilla:versión:huella`; como la versión vigente se relee en cada solicitud y las publicaciones son inmutables, una entrada nunca sirve una estructura superada. Publicar una plantilla además desaloja las entradas de esa plantilla (`invalidateTemplateCache`). Cada lectura resuelve sus estructuras en un mapa propio de su instantánea (`public/template-structures.ts`) antes de cargar las que faltan, de modo que un desalojo concurrente no convierte una lectura válida en 503. La prueba de integración lee inmediatamente después de cada publicación.

### 2.9 Huella de contenido v2

`fingerprintAlgorithm = 'illapa-content/2'`: los valores de composición ausentes (`NULL`, `hidden = false`, sin plantilla) no entran en el digest, que es byte a byte el de la versión 1 para cualquier revisión sin composición. El algoritmo de cada revisión se guarda en `editorial_revisions.fingerprint_algorithm` (las filas anteriores leen `illapa-content/1` por defecto, sin reescribirse) y selecciona el verificador: una revisión de versión 1 solo verifica con valores de composición neutros. Probado con revisiones aprobadas reales anteriores a la migración.

### 2.10 Referencias retenidas y cambio de plantilla

- Las referencias (medios, enlaces) de componentes fuera de la composición efectiva de la revisión (ocultos, retirados, inactivos; la misma resolución que la lectura) son datos editoriales **retenidos**: conservan los controles de sitio y forma, pero no se les exige disponibilidad pública, no cuentan para el presupuesto de publicación y no entran en el registro de enlaces publicado. Ocultar un componente cuya imagen fue retirada permite republicar la página; mostrarlo otra vez exige un medio válido.
- Cambiar de plantilla conserva los datos de la anterior inactivos (asociados a la identidad de sus componentes, que existe en alguna publicación con ese tipo) sin bloquear; vuelven a mostrarse si la página se vincula de nuevo a aquella.
- Las listas del módulo (plantillas, páginas, catálogo) se buscan y paginan; la plantilla, la página seleccionada y la plantilla vinculada se leen por su ID.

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
| Una instancia en dos componentes | Procedencia única en la estructura y en todo el historial (modelo y SQL); el emparejamiento consume cada instancia una vez |
| Impacto que autoriza retirar un componente visible | Impacto calculado con el mismo emparejamiento que la lectura; los conflictos nuevos bloquean |
| Promoción publicada sin revisión | Aprobación independiente (distinta de quien la preparó) en comando, PostgreSQL y UI |
| Evidencia atestada que contradice el flujo | Máquina de estados, igualdad publicación↔decisión, títulos, origen de promociones y registro de usos comprobados en SQL |
| Publicar sobre un impacto no revisado o cambiado | Huella del impacto obligatoria y recalculada en la transacción |

## 6. Consecuencias, riesgos y pendientes

- Autoridad global de plantillas separada en `templates.manage`, `templates.review` y `templates.publish`. El workspace, historial e impacto son legibles para quien debe decidir; ese acceso no concede edición. El catálogo publicado es legible con `pages.read` y no depende del idioma seleccionado. Las ACL y guardias se conservan al reaplicar `illapa_apply_privileges()` y al ensayar la cadena completa de migraciones.
- Riesgo residual: la clave de atestación es compartida por el proceso CMS; con ella y la credencial de ejecución pueden firmarse actores distintos en una misma transacción. PostgreSQL ya no acepta evidencia menos estricta que el flujo, pero la separación de personas no resiste el compromiso de esa clave (igual que el resto de decisiones TER-34).
- `editorial/workflow.ts` solo añade la vinculación identidad↔tipo de las instancias, la composición efectiva para las referencias y el algoritmo de huella; el vínculo, las instancias y la visibilidad son campos de la página y entran en su revisión y huella.
- El borrador de trabajo (`templates`, `templates_slots`) no está protegido por triggers; lo que llega a páginas y lectura pública son revisiones y publicaciones atestadas.
- El impacto se evalúa hasta 5 000 revisiones de página vinculadas por plantilla; por encima la publicación se rechaza.
- Imágenes gobernadas en componentes: probado en integración el retiro de un medio, la ocultación del componente y su reactivación con otro medio. No probado con varios procesos CMS ni con imágenes HTTP de extremo a extremo en componentes de plantilla.
- Restaurar un slot, recuperar su ancla o pasar de plantilla fija a flexible revalida las dependencias que vuelven a mostrarse. El impacto identifica las páginas con medios no disponibles y bloquea la publicación global (409), conservando la publicación anterior. Los enlaces internos se obtienen del snapshot efectivo verificado, incluso cuando un índice histórico omitió el slot retirado; no se reescriben revisiones aprobadas.
