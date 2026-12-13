# Páginas unificadas — modelo, rutas y contrato público v2

Referencia del modelo editorial unificado de ADR-007, verificada contra `apps/cms` y `packages/contracts` (revisión TER-37/38/42: perfiles, datos de perfil, políticas por perfil, configuración de categorías y migración del contenido anterior). Lo que el ADR prevé y todavía no existe se indica en §7.

**Vocabulario.** *Categoría*: clasificación y jerarquía del sitio; fija el prefijo de la ruta. *Perfil*: estructura de los datos especializados de una página (`profileData`). *Plantilla*: composición global reutilizable de componentes (ADR-009). *Componente*: unidad tipada de contenido dentro de una página (`sections`). El panel de Páginas muestra esta distinción junto al selector de perfil.

## 1. Páginas

`pages` es la colección de contenido publicable del modelo unificado. Cada página pertenece a un único sitio y conserva su identidad entre versiones.

| Campo | Regla |
|---|---|
| `title` | Obligatorio; origen del H1 público. |
| `summary`, `body` | Obligatorios al enviar a revisión. `body` se publica como primer componente `rich-text` en v2. |
| `pageKind` («Perfil de contenido») | Incorporados: `generic` (por defecto), `home`, `institutional`, `commercial-hub`, `library`, `tour`, `destination`, `experience`, `article`, `category-landing`; o `declarative` (§1.1). El perfil se selecciona en la página. Cambiarlo en el panel cuando hay datos especializados requiere confirmar que se vaciarán esos datos del borrador. |
| `profileDefinition` | Solo para `declarative`: versión exacta de una definición declarativa del mismo sitio. |
| `profileData` | Datos especializados del perfil, validados por el servidor (§1.1). |
| `profileVersion` | Versión del esquema del perfil; la fija el servidor. |
| `relatedPages` | Páginas relacionadas del mismo sitio. |
| `slug` | Segmento de ruta. El servidor lo normaliza (minúsculas ASCII, números y guiones, ≤ 80); si está vacío, se deriva del título. |
| `primaryCategory` | Opcional; categoría del mismo sitio que determina la ruta canónica. |
| `categories`, `tags` | Clasificación secundaria. Nunca generan URL. |
| `sections` | Componentes del catálogo global (§4); máximo 80, y como máximo 100 componentes públicos proyectados (la introducción cuenta uno y cada bloque v1 «Texto con encabezado» cuenta dos). |
| `pathname` | **Derivado por el servidor** (§2). El formulario de páginas lo muestra solo como lectura. |
| `seo`, `mediaReferences`, `contextualLinks`, `highlights` | Conservados del modelo anterior. |

Las páginas existentes sin `slug` ni `primaryCategory` conservan su ruta revisada hasta que una persona editora adopta el modelo (añadiendo slug o categoría). Un llamante que envía una ruta explícita al crear sin slug ni categoría también la conserva, por compatibilidad con v1.

### 1.1 Perfiles y datos de perfil

Los perfiles son descriptores cerrados y tipados (`apps/cms/src/profiles/model.ts`): texto, texto largo, entero con límites, sí/no, fecha, opción, URL pública, texto enriquecido Lexical, referencia a una página del sitio, listas de filas y grupos. Un único validador puro (`profiles/validate.ts`) se aplica al guardar (admite datos incompletos), al enviar, al aprobar y al publicar (exige datos completos), y lo reutilizan la migración y las pruebas. Rechaza claves desconocidas, tipos y rangos incorrectos, caracteres de control y HTML; devuelve el valor normalizado que se almacena y las referencias que el flujo autoriza (mismo sitio; publicadas al publicar).

| Perfil | Datos especializados (claves) |
|---|---|
| `tour` | `productIdentity` (estable; única por sitio entre tours publicados), `durationDays` (1–365), `itinerary` (etapa, título, descripción enriquecida), `inclusions`, `exclusions`, `difficulty`, `faq`, `cta` (texto, referencia comercial, evidencia; todo o nada) |
| `destination` | `geographicDescription`, `parent` (página de destino superior) |
| `experience` | `activityIdentity` |
| `article` | `primaryTopic`, `searchIntent`, `authorName`, `editorialKind`, `sources` (fuente, URL pública, fecha de consulta), `reviewedAt`, `contentUpdatedAt` |
| `category-landing` | Sin datos; ocupa la ruta de su categoría principal |
| `generic`, `home`, `institutional`, `commercial-hub`, `library` | Sin datos especializados |

Las claves de los perfiles especializados coinciden con los campos de las colecciones anteriores, de modo que el contenido migra sin renombrar y la proyección v1 de compatibilidad lo reconstruye (§6).

**Perfiles declarativos.** Una definición declarativa del sitio (ADR-004; se crea desde Configuración › Contenido de apoyo con `declarative.manage`) puede usarse como perfil: `pageKind = declarative` y `profileDefinition` = la versión elegida. Sus campos usan el catálogo cerrado declarativo y sus límites (texto de una línea, texto largo, entero, sí/no, fecha AAAA-MM-DD, opción). El servidor resuelve la definición en el sitio de la página; PostgreSQL lo garantiza con una FK compuesta. Su clave de política es `declarative:<clave>`.

**Políticas por perfil.** `editorial_policies.profile` (opcional, solo para Páginas) acota una política a un perfil (`tour`, `article`, `declarative:<clave>`…). La política efectiva de una página es la última revisión de su perfil y, si no existe, la de Páginas. La aplicación y el trigger de envío usan la misma función (`illapa_current_policy`). Las revisiones son consecutivas por ámbito (sitio × colección × perfil). La publicación directa sigue el mismo ámbito; `directProfiles` admite además `declarative` para todos los perfiles declarativos.

**Editor.** En Páginas, la sección «Perfil y datos especializados» permite elegir el perfil (incorporado o declarativo del sitio) y editar sus datos. Cambiar de perfil vacía los datos especializados. Los errores de validación del servidor indican el campo (`profileData.<clave>`).

## 2. Derivación de rutas

Función pura en `apps/cms/src/routing/derive.ts`; el comando editorial la invoca desde `apps/cms/src/editorial/pageRoutes.ts`, dentro de su transacción y del bloqueo de autoridad.

- `home` → `/`. Una portada no puede tener categoría principal.
- Con categoría principal → ruta de la cadena de categorías + slug. Ejemplo: `destinos › cusco` y `machu-picchu` → `/destinos/cusco/machu-picchu/`.
- Sin categoría principal → `/slug/`.
- `category-landing` → exactamente la ruta de su categoría principal (obligatoria).

Dos modos:

- **Borrador** (guardar, enviar a revisión): slugs y jerarquía del último guardado de cada categoría (`taxonomy_slug_claims` y `content_links`, ranura `draft`).
- **Publicado** (publicar): solo slugs y jerarquía publicados. Si la categoría principal o una superior no está publicada, la publicación se rechaza con 409.

Al enviar a revisión y al publicar, el servidor vuelve a derivar la ruta y exige que coincida con la almacenada en la versión (`assertPageRoute`). Si las categorías cambiaron, la página debe guardarse de nuevo; en publicación, devolverse a borrador y revisarse otra vez.

## 3. Restricciones

| Restricción | Implementación |
|---|---|
| Profundidad de categorías ≤ 4 niveles | `assertCategoryDepth` (servidor) y `categoryChain` |
| Sin ciclos; categoría superior del mismo sitio | Comprobación recursiva y de sitio existente en `authorizeReferences` |
| Slug de categoría único **en todo el sitio** | `taxonomy_slug_claims` (clave sitio + slug). Dos subcategorías con el mismo slug bajo padres distintos no son posibles en esta entrega |
| Ruta de página única por sitio y concurrente | `route_claims` (clave sitio + ruta, `ON CONFLICT`); historial atestado en `route_events` |
| Rutas técnicas reservadas | `normalizePathname`: `admin`, `api`, `_next`, `_vercel`, `robots.txt`, `sitemap*`, `favicon.ico` como primer segmento; ≤ 240 caracteres |
| Página con la misma ruta que una categoría | Rechazo 409 en la derivación |
| Cambiar `slug` o `parent` de una categoría con páginas publicadas dependientes (en ella o en sus subcategorías) | Rechazo 409 al guardar y al publicar la categoría (`assertCategoryRoutesStable`). Ninguna ruta publicada cambia, no se liberan rutas históricas ni se crean redirecciones |
| Eliminación de categorías | Prohibida en la API; no hay cascadas |
| Categoría con la ruta de una página | Rechazo 409 al guardar o publicar la categoría si su ruta o la de una subcategoría ya pertenece a una página (reservada, publicada o histórica) |
| Sitio activo | Si la petición del navegador trae sitio activo, el comando editorial y el espacio editorial rechazan (409) operar sobre otro sitio |
| Página de aterrizaje | Una por categoría (misma ruta en `route_claims`). `categories.landingPage` solo admite una página `category-landing` de esa categoría; al publicar la categoría, la página debe estar publicada |
| Configuración de categoría | `landingPage`, `seoTitle`, `seoDescription`. `defaultProfile` se conserva únicamente en el esquema y las revisiones históricas para verificar sus huellas y aprobaciones. Las revisiones nuevas guardan ese campo como nulo. |
| Contenido anterior migrado | Las colecciones anteriores de un sitio migrado son de solo lectura (409 y trigger `illapa_legacy_read_only`) |

## 4. Catálogo global de componentes

Una definición por componente para todos los sitios: bloques Payload en `apps/cms/src/collections/content/blocks.ts`, límites y versiones en `packages/contracts/components-v1.ts` (todas en `schemaVersion` 1), validación de servidor en `apps/cms/src/editorial/components.ts`. Las instancias pertenecen a cada página y, por tanto, a un único sitio: editar un FAQ en un sitio no afecta a otro.

| Bloque (panel) | Tipo público v2 | Campos | Límites |
|---|---|---|---|
| `heading` · Encabezado | `heading` | nivel H2–H6, texto | texto ≤ 500 |
| `rich-text` · Texto enriquecido | `rich-text` | contenido Lexical | validación Lexical existente |
| `faq` · Preguntas frecuentes | `faq` | pregunta, respuesta | ≤ 30; 500 / 4000 |
| `governed-image` · Imagen | `image` | encabezado, medio gobernado del sitio o URL externa gobernada | medio publicado o host permitido por ajustes publicados; alt, licencia y crédito externos obligatorios |
| `video` · Vídeo | `video` | dirección, título accesible | §5 |
| `gallery` · Galería | `gallery` | imágenes gobernadas y pies | ≤ 24 |
| `list` · Lista | `list` | estilo (viñetas / numerada), elementos | ≤ 50; 1000 |
| `links` · Enlaces | `links` | texto, tipo, página del sitio **o** dirección externa | ≤ 30; §5 |
| `itinerary` · Itinerario | `itinerary` | día, título, descripción | ≤ 60 etapas; día 1–365 |
| `table` · Tabla | `table` | título, columnas, filas de celdas | ≤ 8 columnas, ≤ 60 filas, celda ≤ 500; cada fila con una celda por columna al enviar |
| `cta` · Llamada a la acción | `cta` | encabezado, texto, etiqueta, destino interno | se omite si el destino no es público |
| `selection` · Contenido relacionado | `related-content` | encabezado, contenidos del sitio | ≤ 12 en v2 |
| `hero` · Portada | `hero` | encabezado, texto, imagen gobernada | — |
| `prose` · Texto con encabezado (v1) | `heading` + `rich-text` | se conserva para páginas existentes | — |

`heading`, `rich-text`, `faq`, `video`, `list`, `links`, `itinerary` y `table` solo son representables en v2.

Cada instancia almacena `schemaVersion`; la ausencia histórica se interpreta como versión 1 fija y mantiene la huella aprobada. El servidor rechaza versiones futuras y aplica las restricciones de componentes sobre la composición efectiva: `hero` para `home`/`category-landing`, `itinerary` para `tour`/`experience`/`generic`. La compatibilidad de páginas históricas v1 se conserva según [COMPONENT_GOVERNANCE.md](COMPONENT_GOVERNANCE.md). Una restauración global vuelve a validar todos los componentes que se hacen efectivos.

## 5. Direcciones externas y vídeo

**El CMS nunca descarga una dirección editorial**; la validación es solo de forma.

- Enlaces externos (`validateExternalLink`): `https`, nombre de host público con punto, sin credenciales, puerto, IP, punto final, `localhost` ni sufijos internos (`.local`, `.internal`, `.intranet`, `.lan`, `.home`, `.corp`, `.localdomain`).
- Vídeo (`parseVideoUrl`): YouTube (`watch?v=` con un único `v`, `embed`, `shorts`, `live`, `youtu.be`) o Vimeo (`vimeo.com/<id>`, `player.vimeo.com/video/<id>`), con ruta canónica comprobada sobre el texto escrito (sin `..`, `%2e`, barras invertidas, dobles ni finales). Se publica solo `{ provider, videoId }`; la plantilla Next.js usa `youtube-nocookie.com` o `player.vimeo.com`.
- No se admite HTML ni `iframe` aportados por redactores.
- Imágenes externas: URL HTTPS validada y host exacto autorizado por la versión publicada de `site-settings.externalImageHosts`; alt, licencia y crédito obligatorios. Un borrador de ajustes no concede hosts. La retirada del permiso impide servir datos obsoletos y bloquea una restauración que los reactivaría. Véase [COMPONENT_GOVERNANCE.md](COMPONENT_GOVERNANCE.md).

## 6. Contratos públicos

- **v2** (`GET /public/v2/page?siteId&pathname`, especificación `packages/contracts/public-v2.openapi.json`, tipos y validador `packages/contracts/public-page-v2.ts`): reutiliza el núcleo de v1 (reserva de ruta, evento atestado, versión nativa exacta, huella, sitio activo, medios y enlaces disponibles) y proyecta componentes tipados. Mismos parámetros, lista de sitios permitidos (`PUBLIC_READ_SITE_IDS`), cabeceras `no-store`/`noindex` y errores que v1.
- **v1** queda congelado: una página unificada con componentes v2 o un perfil distinto de `home`, `institutional`, `commercial-hub` y `library` responde **404** en v1 (no representable) y no aparece en sus listados. Las imágenes de páginas v2 se validan con la proyección v2 del mismo snapshot.
- **Compatibilidad v1 del contenido migrado** (`public/legacy-compat.ts`): una ruta transferida a la página que sustituye a un tour, destino, experiencia o artículo se sirve en v1 como ese documento (discriminante `collection`, identidad en enlaces y relaciones, migas y descendientes de destinos, listados por modelo, filtros `category`/`tag`/`related` y menús de ajustes), a partir del snapshot aprobado y la evidencia de la página. La migración comprueba que la salida v1 es idéntica antes y después (`docs/runbooks/LEGACY_CONTENT_MIGRATION.md`).
- El contrato v2 aditivo incluye el sobre `profile` con clave, tipo, versión y datos públicos tipados. Los campos privados y evidencias comerciales se excluyen. Un perfil declarativo requiere exposición gobernada de su versión; revocarla elimina el sobre en la siguiente lectura, sin retirar la página. Las relaciones geográficas consultan la publicación del destino, nunca su borrador.

## 7. Pendiente (no implementado en esta entrega)

- Reubicación atestada de rutas (`relocateRoutes`, diseño en ADR-007 §2.5): sigue bloqueado con 409 el cambio de slug o padre de una categoría con páginas publicadas. M5 (retirada de v1 y de las colecciones anteriores) requiere aprobación posterior.
- Traslado automático de las políticas por colección anteriores (`tours`, `articles`…) a políticas de perfil: decisión del responsable de políticas.
- Transformaciones entre versiones de un perfil incorporado (todas en versión 1).
- FK compuesta `(site_id, parent_id)` y protección SQL de reservas `previous`.
