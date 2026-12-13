# ADR-007 — Modelo editorial unificado: Usuarios, Categorías, Páginas y Plantillas

Estado: **decisión funcional vigente** por el mandato del responsable técnico del 5–6 de diciembre de 2026 y [MVP-SPEC](../content-model/MVP-SPEC.md). La aceptación técnica exige evidencia sobre el HEAD final y no se acredita por este estado. Las «Decisiones vigentes» siguientes prevalecen sobre el inventario de origen. Sustituye la organización por colecciones comerciales independientes; ADR-003 (rutas), ADR-004 (datos declarativos) y ADR-006 (políticas) se conservan donde no contradicen el mandato, ADR-008 y ADR-009.

Base verificada: rama `agent/illapa-cms-restructure` sobre `afd1fc7` (PR #28). Payload 3.93.0, Next.js 16.3.3, React 19.2.6, PostgreSQL con `push: false`.

## 0. Decisiones vigentes

Corrección técnica de la unidad D (TER-37/38/42, 07-12-2026; su revisión independiente sigue pendiente): el corte conserva una línea base durable y no publica rutas antes de reconciliar en la misma transacción. El nuevo autor es el actor de migración actual, sin suspender triggers; los autores, estados, votos y eventos originales quedan en su evidencia y en `legacy_content_map.provenance`. Cada revisión transformada registra por qué requiere una nueva revisión; una publicación existente se transfiere con `publication_mode=transfer`, evento fuente y ejecución, sin atribuir una aprobación nueva al revisor histórico. Un rollback verifica versiones, estados y claims exactos de **todas** las páginas, incluso borradores copiados publicados posteriormente. El preflight bloquea diferencias de política antes de congelar. El runtime HTTP rechaza conexiones propietarias o superusuario; los jobs explícitos de Payload constituyen el contexto de propietario. Véase el runbook actualizado para interrupción, recuperación y reversión.

El contrato v2 aditivo `2.3.0` proyecta `profile` (clave, tipo, versión y datos publicables tipados) desde el snapshot verificado. Los atributos declarativos privados, la identidad comercial del Tour y las referencias/evidencias comerciales del CTA no se publican. Los enlaces a documentos anteriores siguen el mapa verificado del mismo sitio hacia la página sustituta sin cambiar snapshots. Categorías siguen siendo la única fuente de la ruta canónica; la relación geográfica solo admite páginas Destino del mismo sitio y la ascendencia histórica se limita a la compatibilidad v1.

1. **Cuatro módulos principales**: Usuarios, Categorías, Páginas y Plantillas (TER-46/47, ADR-009), filtrados por permisos efectivos. **Configuración** es un acceso secundario que agrupa sitio activo, personas y permisos, contenido de apoyo y auditoría. Ocultar un módulo no es un control de seguridad.
2. **El administrador global es una autoridad de confianza** y no queda restringido por membresías: recibe las capacidades globales y las de cada sitio no archivado (ADR-008). Sigue sujeto a bloqueo de cuenta y a la separación de funciones del flujo supervisado. Sustituye la frase de §2.2 según la cual un administrador sin membresía no tiene acceso editorial.
3. **Roles y capacidades configurables** (ADR-008): un catálogo cerrado de capacidades y roles definidos desde el CMS. Los roles predefinidos (Editor, Revisor, Publicador) son preajustes, no la única autoridad.
4. **Publicación directa explícita** además de la supervisada: la decide la política vigente del sitio, la colección y el perfil (ADR-006, ADR-008); el administrador global puede publicar directamente un borrador vigente.
5. **La composición la gobierna el CMS** (plantillas, orden, visibilidad, componentes; ADR-009). Next.js solo presenta los contratos publicados y no decide la composición.
6. **Vocabulario**: *Categoría* = clasificación y jerarquía del sitio (fija el prefijo de la ruta); *Perfil* = estructura de los datos especializados de una página (`profileData`); *Plantilla* = composición global reutilizable de componentes; *Componente* = unidad tipada de contenido dentro de una página. Ninguno de ellos admite código, HTML, CSS, JavaScript ni `iframe` aportados desde el panel.

## 1. Contexto

La aceptación humana del CMS identificó que la administración expone colecciones técnicas, que la clasificación comercial (Tours, Destinos, Experiencias, Artículos) está fijada en código como colecciones independientes y que no existe un flujo editorial dinámico: crear una clasificación nueva exige código, migración y despliegue.

### 1.1 Inventario de origen, anterior al MVP

| Elemento | Implementación actual | Observación |
|---|---|---|
| Tipos de contenido | `tours`, `destinations`, `experiences`, `articles`, `pages` generados con `editorialCollection()` (`apps/cms/src/payload.config.ts`) | Cada tipo es una tabla Payload con sus versiones `_v`; los campos especializados viven en `collections/content/fields.ts` |
| Taxonomías | `categories`, `tags` con `parent`, `slug`, `sortOrder`, `indexIntent`, `image` | Ya admiten jerarquía, detección de ciclos (`editorial/content.ts`, CTE recursiva, máx. 20 ancestros) y reservas de slug por sitio (`taxonomy_slug_claims`) |
| Bloques | `prose`, `selection`, `governed-image`, `hero`, `cta`, `gallery`, solo permitidos en `pages` (`collections/content/blocks.ts`) | Contrato público `packages/contracts/page-blocks-v1` |
| Flujo editorial | Comando único `POST /api/<colección>/editorial` (`editorial/workflow.ts`): create, edit, submit, approve, reject, return, publish | Genérico respecto a la colección; huella SHA-256 de la versión aprobada; separación de funciones; políticas ADR-006 |
| Rutas | `pathname` editable en cada documento; `route_claims` (unicidad por sitio, cualquier colección) y `route_events` (historial atestado) | `destinations` deriva breadcrumbs de su propia jerarquía |
| Sitios | `sites` con `siteId` inmutable, `market`, `primaryLocale`, `status` | El selector de cabecera visible hoy es el selector de **locale** de Payload, no de sitio |
| Lectura editorial | `readSite` limita por membresías; no existe noción de sitio activo | Los listados mezclan todos los sitios del usuario |
| Editor | Espacio editorial propio (`admin/EditorialWorkspace.tsx`) dirigido por el esquema serializado en `editorial/workspace.ts` | Guarda mediante el comando seguro; no usa el formulario nativo de Payload |
| Datos declarativos | `declarative-definitions/entries/exposures` (ADR-004) | Tipos de datos sin rutas ni plantillas |
| Contrato público | `/public/v1/*` con `contentType` ∈ tipos actuales | Semántica dependiente de las colecciones actuales |

El inventario detallado por colección, dependencia, prueba y documento se adjunta en `docs/content-model/RESTRUCTURE_INVENTORY.md` (entregado por la auditoría de solo lectura de la Fase 1).

## 2. Decisión

### 2.1 Módulos administrativos

La navegación principal contiene **Usuarios**, **Categorías**, **Páginas** y **Plantillas** (§0.1), filtrados por permisos efectivos. Usa `admin.components.Nav`, una extensión soportada de Payload. **Configuración** es un acceso secundario disponible cuando el usuario tiene funciones que puede administrar, agrupadas por contexto:

- *Sitio activo*: ajustes del sitio, marca, navegación, SEO del sitio, políticas de medios externos.
- *Personas y permisos* (administración): sitios, membresías, políticas editoriales, delegaciones.
- *Contenido de apoyo*: biblioteca de medios, etiquetas, definiciones declarativas, exposición pública.
- *Auditoría*: consulta de eventos (solo lectura, administración).

Ocultar una colección de la navegación no se considera control de seguridad: la autorización sigue en `access`, hooks, comando editorial, roles PostgreSQL y guardias de base de datos.

**Actualización TER-43 (07-12-2026, corrección funcional, pendiente de revisión independiente y aceptación):** la navegación plana se sustituye por módulos desplegables con submódulos (Usuarios, Categorías, Páginas, Plantillas, Componentes y, como acceso secundario, Configuración), derivados de un árbol tipado único con breadcrumbs, regreso contextual y estado en la URL. La agrupación anterior de Configuración se reorganiza por responsabilidad (sitios y mercados, ajustes del sitio por sección, medios, políticas con sus delegaciones, tipos declarativos con registros y exposiciones, contenido heredado como acceso técnico); la consulta de permisos y la auditoría pasan a Usuarios. Contrato y comportamiento: [ADMIN_NAVIGATION](../content-model/ADMIN_NAVIGATION.md).

### 2.2 Sitio administrativo activo

Se distinguen explícitamente `siteId` (identidad estable), `market`, `primaryLocale` (idioma del contenido del sitio) y `adminLocale` (idioma de la interfaz, fijo en español).

- La cabecera lista sitios no archivados con autoridad efectiva. El administrador global accede a todos ellos sin membresía; los demás usuarios dependen de sus capacidades y membresías vigentes (ADR-008).
- Seleccionar un sitio (`POST`) exige cabecera `Origin` presente y del mismo host (incluido el puerto); `http` solo se admite en hosts de bucle local. Sin un origen público configurado, el servidor no puede conocer el esquema de la conexión del navegador detrás de un proxy; el `Origin` lo fija el navegador y no es falsificable por scripts de otras páginas, por lo que `Secure` se fija cuando ese origen es `https`. Cuando exista la variable de origen público del despliegue (TER-29), la comparación pasará a ser contra ese valor completo.
- Una cookie que designa un sitio archivado produce un alcance vacío, igual que una que designa un sitio sin membresía.
- El cambio se solicita a `POST /api/editorial/active-site`, que valida sesión, mismo origen, membresía y estado del sitio, y responde con una cookie `illapa-active-site` (`HttpOnly`, `SameSite=Strict`, `Secure` fuera de local, valor = `siteId`).
- La cookie es una preferencia del navegador de 30 días, no una fila por usuario. `ActiveSiteProvider` comparte los selectores y cancela solicitudes al cambiar la identidad. Web Locks coordina las pestañas; la selección automática conserva una selección ya vigente. Sin esa API, la selección es explícita. Un formulario con cambios permanece intacto hasta confirmar el cambio de contexto.
- La cookie **solo estrecha** el alcance: `readSite` pasa a devolver `membresías ∩ {sitio activo}`. Una cookie manipulada hacia un sitio sin membresía produce un conjunto vacío, nunca más acceso. El comando editorial vuelve a comprobar la membresía en la transacción (comportamiento actual).
- Las creaciones toman el sitio activo como `siteId` por defecto; el servidor rechaza cualquier `siteId` fuera de las membresías.
- El espacio editorial deriva su sitio del sitio activo del servidor y deja de mantener una selección propia. Antes de guardar o recargar compara ambos: si otra pestaña cambió el sitio activo, conserva el borrador local y pide confirmación, en lugar de guardar en un sitio y recargar desde otro. Los manejadores `GET/POST /api/editorial/active-site` (`editorial/activeSite.ts`) se registran en la misma entrega que el selector de cabecera (`admin/SiteSelector.tsx`) y esta sincronización (`admin/EditorialWorkspace.tsx`): el espacio editorial toma su sitio del contexto del servidor, no mantiene una selección propia y vuelve a comprobar el sitio activo antes de cada guardado o transición; si otra pestaña lo cambió, bloquea la operación y conserva el borrador local.
- Al cambiar de sitio, el editor con cambios sin guardar muestra una confirmación (guardar / descartar / cancelar) antes de recargar el contexto. Con un registro o una creación abiertos en un módulo del sitio, el contexto nuevo abre el listado de ese módulo, no el registro del sitio anterior (TER-43); los módulos globales conservan su dirección.
- El selector actualiza también el locale de Payload a `primaryLocale` para que los textos localizados de medios se muestren en el idioma del sitio. La localización de Payload se mantiene porque `media.title`/`media.alt` son localizados y las tablas `_v` contienen `published_locale`; retirarla exigiría una migración sin beneficio funcional.

### 2.3 Categorías dinámicas y jerárquicas

Se **evoluciona** la colección `categories` existente; no se crea una tabla ni una colección por categoría.

Campos: `site`, `title` (nombre), `slug` (segmento de ruta), `description`, `parent` (opcional, mismo sitio), `sortOrder`, estado editorial (flujo existente), `seo` (implementado como `seoTitle` y `seoDescription`, además de `indexIntent`), `image`, `defaultProfile` (perfil incorporado sugerido para páginas nuevas; el servidor lo aplica al crear una página en la categoría sin perfil explícito), `landingPage` (opcional).

**Implementado (TER-37).** `landingPage` solo admite una página del mismo sitio con perfil `category-landing` cuya categoría principal es esa categoría (borrador al guardar; revisión publicada al publicar la categoría). Por eso la página de aterrizaje se publica antes de que la categoría la nombre. La página de aterrizaje reserva en `route_claims` exactamente la ruta de su categoría, como propietaria `pages`; no se crea una reserva con `collection = 'categories'`. La comprobación de colisiones página↔categoría admite únicamente esa coincidencia, y dos páginas de aterrizaje de la misma categoría colisionan en la clave del registro de rutas.

Invariantes en servidor y base de datos:

1. Padre del mismo sitio (ya implementado en `authorizeReferences`).
2. Sin ciclos (ya implementado) y **profundidad máxima 4** (se reduce del límite actual de 20 para mantener rutas legibles y acotar el coste de derivación).
3. Slug único entre hermanos del mismo sitio; la ruta completa de la categoría (`/padre/hijo/`) se reserva en `route_claims` con `collection = 'categories'`, lo que impide colisiones con páginas.
4. Eliminación: prohibida en la API (`delete: () => false`, comportamiento actual). Retirar una categoría con páginas o subcategorías dependientes exige la operación explícita de **retirada** (§2.5), que lista dependientes y requiere reasignación previa. No hay cascadas.

`tags` se mantiene como taxonomía plana secundaria, accesible desde Configuración.

### 2.4 Páginas unificadas y perfiles de contenido

`pages` pasa a ser la **única** colección de contenido publicable. Se conserva su identidad (`id`) para los registros existentes.

| Campo | Regla |
|---|---|
| `title` | Obligatorio; origen del H1 público |
| `slug` | Segmento normalizado (`[a-z0-9-]`, ≤ 80) |
| `primaryCategory` | Opcional; determina la ruta canónica |
| `secondaryCategories` | Opcional; clasificación y listados, nunca generan URL |
| `tags` | Opcional |
| `profile` (`pageKind`) | `generic`, `home`, `institutional`, `commercial-hub`, `library`, `tour`, `destination`, `experience`, `article`, `category-landing` o `declarative` |
| `profileDefinition` | Solo con `declarative`: versión inmutable de una definición declarativa **del mismo sitio** (FK compuesta en PostgreSQL) |
| `profileData` | JSON validado por el servidor contra el perfil resuelto (`apps/cms/src/profiles/validate.ts`); los perfiles especializados conservan las claves de las colecciones anteriores (duración, itinerario, inclusiones, autor, fuentes…) |
| `profileVersion` | Versión del esquema del perfil, fijada por el servidor |
| `relatedPages` | Relaciones con otras páginas del sitio (sustituyen a las relaciones con las colecciones anteriores) |
| `summary`, `seo`, `mediaReferences`, `contextualLinks`, `relatedPages` | Conservados |
| `sections` | Bloques del catálogo global (§2.6) |
| `pathname` | **Derivado por el servidor**, de solo lectura para el redactor |

Las políticas editoriales de ADR-006 se seleccionan por `(sitio, colección, perfil)`. **Implementado (TER-37):** `editorial_policies.profile` (nulo = política de toda la colección); la política efectiva es la última revisión del perfil y, si no existe, la última de la colección (`illapa_current_policy`), y la misma función decide en la aplicación y en el trigger de envío; las revisiones son consecutivas por ámbito; la publicación directa (`illapa_direct_policy`) sigue el mismo ámbito. Las políticas que existían para `tours`, `articles`, etc. no se trasladan automáticamente: el responsable de políticas crea, si procede, la política equivalente del perfil (la migración de contenidos no modifica gobierno).

Los perfiles incorporados son código versionado: descriptores cerrados y tipados (`apps/cms/src/profiles/model.ts`). **Revisión:** un perfil también puede ser **declarativo**: una definición declarativa del sitio (ADR-004, creada desde el CMS con `declarative.manage`) usada como estructura de `profileData`, con el mismo catálogo cerrado de tipos (texto, texto largo, entero, sí/no, fecha, opción) y el mismo validador. Una página fija la versión exacta de la definición. Su clave de política es `declarative:<clave>`. No se admite JavaScript, SQL, hooks, HTML, CSS, `iframe` ni lógica comercial desde el panel. El editor de Páginas muestra los campos del perfil elegido; los datos especializados ya no se editan en las colecciones anteriores.

### 2.5 Rutas

Derivación determinista (`routing/derive.ts`, función pura):

- `home` → `/`.
- Con categoría principal → `ruta(categoría) + slug + '/'` (ej. `/destinos/cusco/machu-picchu/`).
- Sin categoría → `/slug/`.
- `category-landing` → exactamente la ruta de su categoría; la categoría la referencia en `landingPage` y la página no reclama otra ruta.

Se reutilizan `normalizePathname` (rutas reservadas, longitud ≤ 240), `route_claims` (unicidad por sitio y concurrencia por `ON CONFLICT`) y `route_events` (historial atestado, sin 301 automáticas).

**Ajustes de persistencia exigidos por la auditoría de la Fase 1.**

- `route_claims` admite hoy una lista cerrada de cinco colecciones (CHECK en `20261120_021000_ter10_routes.ts`); M1 la amplía a `categories` sin retirar los valores antiguos hasta M5.
- La ruta canónica se **materializa** al aprobar: el snapshot aprobado de la página incluye `pathname` derivado y las versiones aprobadas de cada categoría ancestro. La lectura pública resuelve desde ese resultado y no recalcula la jerarquía en caliente.
- Integridad de jerarquía en base de datos: FK compuesta `(site_id, parent_id)` hacia `categories (site_id, id)` y `site` inmutable tras la creación, además de la comprobación recursiva existente serializada bajo el bloqueo de autoridad.
- El trigger que protege las reservas `published` se extiende a `previous`, de modo que el historial de rutas no pueda alterarse.

**Cambios con impacto: primera entrega.** Modificar `slug` o `parent` de una categoría (o de una superior) con páginas publicadas que dependen de ella se **rechaza con 409** en el guardado y en la publicación de la categoría (`assertCategoryRoutesStable` en `editorial/pageRoutes.ts`). Ninguna ruta publicada cambia, ninguna ruta histórica se libera y no se activan redirecciones. La creación de categorías, subcategorías, páginas y componentes no depende de esta capacidad. Una página cuya ruta derivada deja de coincidir con su categoría no puede enviarse a revisión ni publicarse hasta que se guarda de nuevo; al publicar, la ruta se deriva solo de categorías publicadas.

**Reubicación de rutas publicadas (diseño pendiente, no aprobado).** La reubicación de rutas publicadas y el paso M3 requieren una operación propia, `relocateRoutes`, que se diseñará y revisará como unidad independiente. Su diseño parte de estas decisiones y requisitos:

- **Sin estructura duplicada.** No se crea `route_transfers`. Se evoluciona `route_events`, que ya es la evidencia atestada e inmutable de cada decisión de ruta, para registrar también el propietario anterior (colección y documento), la versión de origen y de destino y la huella del plan. Una transferencia es un `route_event` del nuevo propietario cuyo propietario anterior es otro documento; el trigger de publicación se amplía para aceptarla solo con esa evidencia en la misma transacción.
- **Plan inmutable y versionado**, con la lista exacta de documentos (colección y documento), versiones, rutas anteriores y nuevas y su huella SHA-256; aprobación independiente según política y quórum de ADR-006; publicador con autorización vigente.
- **Revalidación bajo el bloqueo de autoridad** antes de aplicar: propietarios vigentes, reservas `reserved`, `published` y `previous` (comparadas por colección y documento con `routeImpact` y `ownerKey`), primeras publicaciones incluidas. Solo se resuelven los conflictos cubiertos por una transferencia aprobada que coincida con la reserva vigente; el intercambio entre propietarios está prohibido.
- **Sin reservas prematuras**: las revisiones del plan no reservan rutas hasta su aplicación; la lectura pública sigue sirviendo los snapshots aprobados anteriores.
- **Atomicidad, idempotencia y antirreplay**: una única transacción; un plan aplicado no puede aplicarse de nuevo; cualquier fallo revierte el lote completo. Límites explícitos de tamaño del plan y de tiempo de operación.
- **Pruebas de seguridad con `illapa_app`**: propietario alterado tras aprobar, transferencia omitida, revisor revocado, snapshot antiguo, plan alterado, autoaprobación y ejecución sin atestación deben abortar el lote completo.
- Los snapshots aprobados anteriores no se modifican nunca.


**Transferencia de rutas de contenido migrado (implementado, TER-37/38).** Distinta de `relocateRoutes`: la ruta publicada de un documento anterior pasa, **sin cambiar de pathname**, a la página que lo sustituye. Es un `route_event` de la página con `transferred_from_collection/document` (CHECK: misma ruta de origen y destino), registrado por la operación de migración del propietario de la base; las reservas `previous` (históricas) permanecen con el propietario anterior y siguen bloqueando su ruta. La reversión registra la transferencia inversa con la misma evidencia. `relocateRoutes` (cambios de ruta por reestructuración de categorías) sigue pendiente, y el cambio estructural de categorías con rutas publicadas sigue rechazado con 409.

### 2.6 Catálogo global de componentes

Definición única en código, compartida por todos los sitios (`packages/contracts/components-v1` para el contrato y `apps/cms/src/components/catalog/*` para la representación Payload). Cada componente declara: identificador estable, `schemaVersion`, campos tipados, validación y límites, etiquetas en español, DTO público discriminado por `type`, reglas de medios y pruebas.

Catálogo inicial: `heading` (H2–H6), `rich-text`, `faq`, `image`, `video`, `gallery`, `list`, `links`, `itinerary`, `table`, `cta`, `related-content`. Los bloques v1 existentes se mapean: `prose` → `heading` + `rich-text`, `governed-image` → `image`, `selection` → `related-content`, `cta` y `gallery` se conservan con nueva versión de esquema; `hero` se mantiene como componente admitido solo en perfiles `home` y `category-landing`.

Las instancias viven dentro de cada página (y por tanto de un único sitio): editar un FAQ en español no puede modificar el portugués. Cada instancia almacena su `schemaVersion`; una nueva versión del catálogo debe aceptar las instancias anteriores o declarar una transformación explícita y probada. Las versiones aprobadas conservan su snapshot y huella: no se reescriben.

El editor de páginas reutiliza el espacio editorial dirigido por esquema existente y se amplía con: añadir/eliminar (con confirmación) componentes, reordenar con botones accesibles (subir/bajar, sin arrastre libre ni canvas), colapsar, validación por campo, detección de cambios sin guardar, diagnóstico de referencias y recuperación tras errores de red. No se introduce JSON, HTML ni JavaScript editable.

### 2.7 Medios y URLs externas

- Medios gobernados del sitio: flujo TER-11 sin cambios.
- Imagen externa: solo `https`, host incluido en la lista permitida del sitio (configuración), sin credenciales, puertos, literales IP ni `localhost`; texto alternativo, licencia y procedencia obligatorios. **El CMS no descarga la URL**; no existe superficie SSRF en el servidor editorial.
- Vídeo: proveedores permitidos (`youtube`, `vimeo`); el servidor extrae y valida el identificador y almacena `{ provider, videoId }`. El renderizado usa un iframe de la plantilla Next.js (dominio `youtube-nocookie.com` para YouTube); no se acepta HTML ni iframes aportados por redactores.

### 2.8 Contrato público

El contrato v1 no cambia de semántica. Durante la transición se sirve mediante una **proyección de compatibilidad** que reconstruye sus discriminantes (`collection`), DTO cerrados, filtros y semántica de imágenes a partir de las páginas migradas y su perfil. **Implementado (TER-37/38)** en `apps/cms/src/public/legacy-compat.ts` y `v1.ts`, `catalog.ts`, `settings.ts`: una ruta transferida se proyecta como el documento anterior (discriminante, identidad en enlaces, relaciones, migas, descendientes, listados, filtros y menús) a partir del snapshot aprobado y la evidencia de la página; mientras la página no se republica, las URL de imagen conservan la generación de la evidencia anterior. Una página con perfil nuevo creada directamente (no migrada) no es representable en v1 (404). Los perfiles y componentes nuevos no se añaden a v1. El modelo nuevo se publica como **v2** aditivo:

- `GET /public/v2/route?siteId&path` → DTO discriminado `{ kind: 'page' | 'category' }` con breadcrumbs, SEO y componentes.
- `GET /public/v2/categories?siteId` → árbol publicado.
- `GET /public/v2/listing?siteId&category` → páginas publicadas paginadas.
- `GET /public/v2/components` → catálogo y versiones admitidas.

Se mantienen aislamiento por `siteId`, lectura exclusiva de versiones aprobadas, plazos, presupuestos de lectura y medios publicados. OpenAPI (Swagger protegido del CMS) y clientes tipados se generan desde el mismo contrato. v1 queda congelado y se retira solo tras acuerdo con el equipo frontend.

### 2.9 Frontend

Integración mínima en `apps/web`: una ruta catch-all por mercado que consulta `/public/v2/route` y renderiza los componentes mediante un registro tipado `type → componente`. No se crea una página de código por categoría o documento. El catch-all excluye explícitamente rutas técnicas y las rutas existentes. El diseño de plantillas sigue siendo responsabilidad del equipo frontend; el alcance se acuerda antes de modificar `apps/web`.

## 3. Alternativas consideradas

| Alternativa | Motivo de descarte |
|---|---|
| A. Ocultar las colecciones antiguas y añadir menús | No unifica el modelo; mantiene dos modelos con reglas duplicadas |
| B. Una colección Payload por categoría creada en ejecución | Requiere DDL y despliegue por categoría; contradice el requisito |
| C. Tabla genérica EAV / JSON libre para el contenido | Pierde tipado, validación, versionado nativo y revisión de huellas |
| D. Colección `routes` editable | Ya descartada en ADR-003: separa la revisión de la URL de la del contenido |
| **E. `pages` unificada + perfiles versionados + categorías jerárquicas (elegida)** | Reutiliza la fábrica, el flujo, el registro de rutas y la seguridad existentes; añade solo DDL de catálogo controlado por código |

## 4. Migración

Transición incremental; cada paso es una migración revisable con `down` probada en base desechable.

| Paso | Contenido | Reversible |
|---|---|---|
| M1 | Esquema aditivo: campos nuevos de `pages`/`categories`, tablas de bloques del catálogo, tabla `legacy_content_map (legacy_collection, legacy_id, page_id, migrated_at)`. **Implementado:** `20261205_025941`, `20261207_010000_profiles`, `20261207_010100_profile_identity`, `20261207_020000_legacy_content_map` | Sí (`down`, base desechable) |
| M2 | Copia de `tours`/`destinations`/`experiences`/`articles` a `pages` con su perfil; informe de reconciliación (recuentos, huellas, rutas, medios, referencias). **Implementado** como operación explícita del propietario (`pnpm --filter @illapa/cms legacy:migrate`, runbook `docs/runbooks/LEGACY_CONTENT_MIGRATION.md`), nunca dentro de `payload migrate`: por sitio y en una transacción; nuevas versiones y huellas para las páginas, evidencia anterior intacta; incluye la transferencia de rutas sin cambio de pathname (§2.5) y verificación de equivalencia v1. **Desviación:** `destinations.parent` se conserva como referencia de página en `profileData.parent` en lugar de convertirse en categorías (convertirlo cambiaría rutas publicadas) | Sí: las tablas origen no se modifican; reversión probada |
| M3 | Publicación de las páginas migradas mediante `relocateRoutes` (§2.5), cuando exista y esté aprobada. **Precondición:** la proyección de compatibilidad v1 (§2.8) está operativa y probada, de modo que una ruta transferida de `tours` a `pages` conserva el discriminante y el DTO v1 a partir del snapshot atestado del nuevo propietario. Las versiones aprobadas originales permanecen intactas. **Revisión (TER-37/38):** para el contenido migrado, la transferencia **sin cambio de ruta** se ejecuta en M2 (§2.5): la sesión propietaria cambia el propietario de la reserva publicada y de la reservada y registra el `route_event` de transferencia en la misma transacción (fuera de la atestación HMAC, como toda migración del propietario); `relocateRoutes` queda para los cambios de ruta | Con plan de reversión probado |
| M4 | Colecciones antiguas en solo lectura y fuera de la administración; v1 sirve las rutas no migradas desde ellas y las migradas mediante la proyección de compatibilidad. **Implementado** por sitio (`legacy_site_freeze`) y por documento migrado, en la aplicación y en PostgreSQL (`illapa_legacy_read_only`). El módulo «Contenido heredado» sigue visible en Configuración solo para consulta | Sí (reversión del sitio) |
| M5 | Retirada de v1 y eliminación de tablas antiguas | **Requiere aprobación específica posterior** (no implementado) |

Requisitos: `push: false`; sin `migrate:fresh`; ensayo sobre base desechable y clon representativo; reconciliación antes/después; copia de seguridad verificada (`tools/ops/verify-restore.mjs`) previa a cualquier ejecución sobre una base persistente.

## 5. Seguridad

Se preservan: denegación por defecto, membresías por sitio, separación de funciones, prohibición de autoaprobación, revocación efectiva, versiones aprobadas inmutables, auditoría, roles PostgreSQL restringidos, atestación de operaciones sensibles, protección del último administrador, validación de relaciones y privacidad de borradores. Amenazas nuevas y controles:

| Amenaza | Control |
|---|---|
| Cookie de sitio activo manipulada | Solo estrecha; intersección con membresías en servidor |
| Ciclo o profundidad abusiva en categorías | CTE recursiva existente + límite 4 en servidor |
| Categoría padre de otro sitio | `authorizeReferences` + `filterOptions` |
| Cambio de slug de categoría que reescribe rutas publicadas | Bloqueo 409 + plan de reubicación aprobado por un tercero |
| URL externa hacia red interna | El CMS no descarga; lista permitida https, sin IP/localhost/puertos |
| Vídeo con HTML arbitrario | Solo `{provider, videoId}` validados |
| Ruta que intercepta endpoints técnicos | Rutas reservadas en `normalizePathname` y exclusiones del catch-all |
| Datos de perfil con claves, tipos o contenido arbitrario (HTML, `iframe`, enlaces) | Validador cerrado por perfil en el comando editorial (borrador y versión completa); Lexical cerrado; URL públicas sin credenciales; CHECK de forma y tamaño en PostgreSQL |
| Perfil declarativo de otro sitio | Resolución por sitio en el servidor y FK compuesta `(profile_definition_id, site_id)` |
| Política de perfil eludida al enviar | `illapa_current_policy` decide en la aplicación y en el trigger de envío |
| Escritura en colecciones anteriores tras migrar | 409 en el comando editorial y trigger `illapa_legacy_read_only` para el rol de ejecución |
| Migración ejecutada por el rol de ejecución | La operación exige sesión propietaria; `ownerMigrationWrite` rechaza cualquier otra; `legacy_content_map` es de solo lectura para `illapa_app` |

## 6. Consecuencias y riesgos

- La migración M2/M3 es la operación de mayor riesgo; se ejecuta solo con aprobación explícita y evidencia de ensayo.
- Durante M2–M4 coexisten temporalmente el modelo antiguo (solo lectura) y el nuevo; el plazo de retirada (M5) debe fijarse con el equipo frontend.
- Las tareas TER-10, TER-13, TER-27, TER-37, TER-38, TER-39 y TER-43 requieren ajustar criterios de aceptación (ver mapa de Linear en la entrega).
