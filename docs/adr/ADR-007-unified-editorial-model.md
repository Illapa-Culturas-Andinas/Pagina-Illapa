# ADR-007 — Modelo editorial unificado: Usuarios, Categorías y Páginas

Estado: **propuesto** (pendiente de aprobación del responsable técnico). Sustituye, una vez aprobado, la decisión de ADR-003 que establecía Tours, Destinations, Experiences y Articles como módulos editoriales independientes. ADR-003 (registro de rutas derivado de versiones), ADR-004 (datos declarativos) y ADR-006 (políticas editoriales) se conservan en todo lo no contradicho aquí.

Base verificada: rama `agent/illapa-cms-restructure` sobre `afd1fc7` (PR #28). Payload 3.93.0, Next.js 16.3.3, React 19.2.6, PostgreSQL con `push: false`.

## 1. Contexto

La aceptación humana del CMS identificó que la administración expone colecciones técnicas, que la clasificación comercial (Tours, Destinos, Experiencias, Artículos) está fijada en código como colecciones independientes y que no existe un flujo editorial dinámico: crear una clasificación nueva exige código, migración y despliegue.

### 1.1 Modelo actual (inventario resumido)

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

### 2.1 Tres módulos administrativos

La navegación principal contiene exclusivamente **Usuarios**, **Categorías** y **Páginas**, filtrados por permisos efectivos. Se sustituye la navegación de Payload por un componente `admin.components.Nav` propio (mecanismo nativo de extensión, sin manipulación del DOM). Bajo los tres módulos aparece un único acceso **Configuración** (vista `admin.components.views`), visible solo si el usuario tiene al menos una función secundaria, que agrupa por contexto:

- *Sitio activo*: ajustes del sitio, marca, navegación, SEO del sitio, políticas de medios externos.
- *Personas y permisos* (administración): sitios, membresías, políticas editoriales, delegaciones.
- *Contenido de apoyo*: biblioteca de medios, etiquetas, definiciones declarativas, exposición pública.
- *Auditoría*: consulta de eventos (solo lectura, administración).

Ocultar una colección de la navegación no se considera control de seguridad: la autorización sigue en `access`, hooks, comando editorial, roles PostgreSQL y guardias de base de datos.

### 2.2 Sitio administrativo activo

Se distinguen explícitamente `siteId` (identidad estable), `market`, `primaryLocale` (idioma del contenido del sitio) y `adminLocale` (idioma de la interfaz, fijo en español).

- Un componente de cabecera (`admin.components.actions`, junto al perfil) lista **solo** los sitios no archivados con membresía vigente. La gestión global de sitios (rol `administrator`) y la selección editorial son permisos distintos: un administrador sin membresía gestiona sitios y membresías desde Configuración, pero no tiene sitios seleccionables ni acceso editorial hasta que se le concede una membresía.
- Seleccionar un sitio (`POST`) exige cabecera `Origin` presente y del mismo host (incluido el puerto); `http` solo se admite en hosts de bucle local. Sin un origen público configurado, el servidor no puede conocer el esquema de la conexión del navegador detrás de un proxy; el `Origin` lo fija el navegador y no es falsificable por scripts de otras páginas, por lo que `Secure` se fija cuando ese origen es `https`. Cuando exista la variable de origen público del despliegue (TER-29), la comparación pasará a ser contra ese valor completo.
- Una cookie que designa un sitio archivado produce un alcance vacío, igual que una que designa un sitio sin membresía.
- El cambio se solicita a `POST /api/editorial/active-site`, que valida sesión, mismo origen, membresía y estado del sitio, y responde con una cookie `illapa-active-site` (`HttpOnly`, `SameSite=Strict`, `Secure` fuera de local, valor = `siteId`).
- La cookie **solo estrecha** el alcance: `readSite` pasa a devolver `membresías ∩ {sitio activo}`. Una cookie manipulada hacia un sitio sin membresía produce un conjunto vacío, nunca más acceso. El comando editorial vuelve a comprobar la membresía en la transacción (comportamiento actual).
- Las creaciones toman el sitio activo como `siteId` por defecto; el servidor rechaza cualquier `siteId` fuera de las membresías.
- El espacio editorial deriva su sitio del sitio activo del servidor y deja de mantener una selección propia. Antes de guardar o recargar compara ambos: si otra pestaña cambió el sitio activo, conserva el borrador local y pide confirmación, en lugar de guardar en un sitio y recargar desde otro. Los manejadores `GET/POST /api/editorial/active-site` existen y están probados (`editorial/activeSite.ts`), pero **no se registran** en la configuración de Payload hasta que el selector de cabecera y esta sincronización del espacio editorial se entreguen en la misma unidad; así ningún cliente, tampoco por REST manual, puede fijar una preferencia que el espacio editorial no siga.
- Al cambiar de sitio, el editor con cambios sin guardar muestra una confirmación (guardar / descartar / cancelar) antes de recargar el contexto.
- El selector actualiza también el locale de Payload a `primaryLocale` para que los textos localizados de medios se muestren en el idioma del sitio. La localización de Payload se mantiene porque `media.title`/`media.alt` son localizados y las tablas `_v` contienen `published_locale`; retirarla exigiría una migración sin beneficio funcional.

### 2.3 Categorías dinámicas y jerárquicas

Se **evoluciona** la colección `categories` existente; no se crea una tabla ni una colección por categoría.

Campos: `site`, `title` (nombre), `slug` (segmento de ruta), `description`, `parent` (opcional, mismo sitio), `sortOrder`, estado editorial (flujo existente), `seo`, `image`, `defaultProfile` (perfil sugerido para páginas nuevas), `landingPage` (opcional).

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
| `profile` | `generic`, `home`, `institutional`, `tour`, `destination`, `experience`, `article`, `category-landing` |
| `profileData` | Grupo por perfil con `admin.condition`; los perfiles especializados conservan los campos actuales (duración, itinerario, inclusiones, autor, fuentes…) |
| `profileVersion` | Versión del esquema del perfil, fijada por el servidor |
| `summary`, `seo`, `mediaReferences`, `contextualLinks`, `relatedPages` | Conservados |
| `sections` | Bloques del catálogo global (§2.6) |
| `pathname` | **Derivado por el servidor**, de solo lectura para el redactor |

Las políticas editoriales de ADR-006 se seleccionan hoy por colección (enum `model`, unicidad `(sitio, modelo, revisión)`). Para conservar exigencias distintas por tipo de contenido, la selección pasa a `(sitio, colección, perfil)`: las políticas existentes de `tours`, `articles`, etc. se trasladan al perfil equivalente de `pages`, y `generic` hereda la política de `pages`.

Los perfiles son código versionado (grupos de campos reutilizables). Una categoría nueva utiliza el perfil `generic` sin cambios de código. No se admite JavaScript, SQL, hooks ni lógica comercial desde el panel. Los datos declarativos de ADR-004 siguen disponibles como datos estructurados auxiliares; no se convierten en perfiles.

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

**Cambios con impacto.** Modificar `slug` o `parent` de una categoría con descendientes publicados no se aplica implícitamente. El flujo es:

1. `GET /api/categories/:id/route-impact` devuelve la lista exacta de rutas publicadas afectadas (anterior → nueva) y las colisiones: destinos duplicados dentro del plan y destinos ya reservados por propietarios que no se mueven (`routeImpact` en `routing/derive.ts`).
2. La publicación de la categoría queda bloqueada (409) mientras existan colisiones o descendientes publicados no incluidos en un **plan de reubicación** aprobado.
3. El plan **no reutiliza** la versión aprobada vigente de cada página: esa versión contiene la ruta anterior, y el trigger de publicación exige una publicación editorial atestada del mismo sitio, documento y versión (`20261127_100001_db_authority.ts`), mientras la lectura pública rechaza un snapshot cuya ruta difiere de la reserva (`public/v1.ts`). En su lugar, el plan genera para cada página afectada una **nueva revisión** cuyo único cambio es la ruta derivada y el `routeChange` (motivo, decisión `replace` o `redirect-proposal`, nota), junto con la nueva revisión de la categoría.
4. El conjunto se somete a revisión como una unidad; un revisor distinto del autor (reglas TER-9/ADR-006) lo aprueba.
5. Las rutas antiguas quedan en el historial; las redirecciones solo se proponen.

**Operación de reubicación atestada (requisito de implementación).** El comando editorial actual (`editorial/workflow.ts`) abre y confirma su propia transacción, rechaza una transacción entrante y reserva la ruta al guardar o enviar una revisión (`routing/registry.ts`), lo que produce `409` mientras la ruta pertenezca a otro propietario. Por ello la reubicación y M3 **no** encadenan comandos existentes. Se implementa una operación de servidor nueva, `relocateRoutes(plan)`, con este contrato:

- *Preparación.* Las revisiones del plan se crean en estado `planned`, con la ruta derivada en su snapshot pero **sin reserva** en `route_claims`; la reserva y la ruta publicada vigente no cambian, y la lectura pública sigue sirviendo los snapshots aprobados anteriores.
- *Aprobación.* El plan completo (lista exacta de documento, versión de origen, versión planificada, ruta anterior y ruta nueva, con su huella SHA-256) es la unidad de revisión; autor y revisor deben ser personas distintas y la política aplicable se evalúa por perfil.
- *Aplicación.* Una única transacción bajo el bloqueo de autoridad verifica la huella del plan aprobado, vuelve a calcular `routeImpact` contra **todas** las reservas del sitio (incluidas las `previous`) y aborta si hay conflictos; después publica cada revisión planificada y transfiere la reserva mediante un registro atestado nuevo `route_transfers` (sitio, ruta, propietario anterior y nuevo, versión, plan, actor, revisor). Una migración amplía el trigger de publicación para aceptar el cambio de propietario de una reserva solo cuando existe esa atestación en la misma transacción.
- *Intercambios.* Dos páginas que intercambian rutas, o una ruta que vuelve a un propietario anterior, son conflictos salvo que el plan los declare como transferencia explícita; `routeImpact` los informa como `reserved`.
- *Fallo.* Cualquier error revierte la transacción completa; las rutas y snapshots originales siguen publicados.

Esta operación, su migración y sus pruebas negativas (snapshot antiguo, plan alterado, autoaprobación, intercambio no declarado, rol de ejecución sin atestación) forman parte de la Fase 5 y requieren revisión independiente antes de cualquier uso en M3.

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

El contrato v1 no cambia de semántica. Durante la transición se sirve mediante una **proyección de compatibilidad** que reconstruye sus discriminantes (`collection`), DTO cerrados, filtros y semántica de imágenes a partir de las páginas migradas y su perfil; la auditoría confirmó que la unificación interna cabe en v1 de este modo. Los perfiles y componentes nuevos no se añaden a v1. El modelo nuevo se publica como **v2** aditivo:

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
| M1 | Esquema aditivo: campos nuevos de `pages`/`categories`, tablas de bloques del catálogo, tabla `legacy_content_map (legacy_collection, legacy_id, page_id, migrated_at)` | Sí (`down`) |
| M2 | Copia de `tours`/`destinations`/`experiences`/`articles` a `pages` con su perfil; conversión de `destinations.parent` en categorías bajo «Destinos»; informe de reconciliación (recuentos, huellas, rutas, medios, referencias) | Sí: las tablas origen no se modifican |
| M3 | Publicación de las páginas migradas mediante la **operación de reubicación atestada** (§2.5), nunca reescribiendo `route_claims` directamente: cada página migrada se prepara como revisión planificada sin reserva, el plan completo se aprueba por un revisor independiente y su aplicación publica las revisiones y transfiere cada reserva del documento de origen a la página con registro `route_transfers` y `route_event` de motivo `model-migration`, en una única transacción. Las versiones aprobadas originales permanecen intactas | Con plan de reversión probado |
| M4 | Colecciones antiguas en solo lectura y fuera de la administración; v1 sigue leyendo de ellas | Sí |
| M5 | Retirada de v1 y eliminación de tablas antiguas | **Requiere aprobación específica posterior** |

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

## 6. Consecuencias y riesgos

- La migración M2/M3 es la operación de mayor riesgo; se ejecuta solo con aprobación explícita y evidencia de ensayo.
- Durante M2–M4 coexisten temporalmente el modelo antiguo (solo lectura) y el nuevo; el plazo de retirada (M5) debe fijarse con el equipo frontend.
- Las tareas TER-10, TER-13, TER-27, TER-37, TER-38, TER-39 y TER-43 requieren ajustar criterios de aceptación (ver mapa de Linear en la entrega).
