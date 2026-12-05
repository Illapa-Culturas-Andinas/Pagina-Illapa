# Páginas unificadas — modelo, rutas y contrato público v2

Referencia del modelo editorial unificado de ADR-007 en su **primera entrega**, verificada contra `apps/cms` y `packages/contracts`. Lo que el ADR prevé y todavía no existe se indica en §7.

## 1. Páginas

`pages` es la colección de contenido publicable del modelo unificado. Cada página pertenece a un único sitio y conserva su identidad entre versiones.

| Campo | Regla |
|---|---|
| `title` | Obligatorio; origen del H1 público. |
| `summary`, `body` | Obligatorios al enviar a revisión. `body` se publica como primer componente `rich-text` en v2. |
| `pageKind` («Perfil de contenido») | `generic` (por defecto), `home`, `institutional`, `commercial-hub`, `library`. |
| `slug` | Segmento de ruta. El servidor lo normaliza (minúsculas ASCII, números y guiones, ≤ 80); si está vacío, se deriva del título. |
| `primaryCategory` | Opcional; categoría del mismo sitio que determina la ruta canónica. |
| `categories`, `tags` | Clasificación secundaria. Nunca generan URL. |
| `sections` | Componentes del catálogo global (§4); máximo 80, y como máximo 100 componentes públicos proyectados (la introducción cuenta uno y cada bloque v1 «Texto con encabezado» cuenta dos). |
| `pathname` | **Derivado por el servidor** (§2). El formulario de páginas lo muestra solo como lectura. |
| `seo`, `mediaReferences`, `contextualLinks`, `highlights` | Conservados del modelo anterior. |

Las páginas existentes sin `slug` ni `primaryCategory` conservan su ruta revisada hasta que una persona editora adopta el modelo (añadiendo slug o categoría). Un llamante que envía una ruta explícita al crear sin slug ni categoría también la conserva, por compatibilidad con v1.

## 2. Derivación de rutas

Función pura en `apps/cms/src/routing/derive.ts`; el comando editorial la invoca desde `apps/cms/src/editorial/pageRoutes.ts`, dentro de su transacción y del bloqueo de autoridad.

- `home` → `/`. Una portada no puede tener categoría principal.
- Con categoría principal → ruta de la cadena de categorías + slug. Ejemplo: `destinos › cusco` y `machu-picchu` → `/destinos/cusco/machu-picchu/`.
- Sin categoría principal → `/slug/`.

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

## 4. Catálogo global de componentes

Una definición por componente para todos los sitios: bloques Payload en `apps/cms/src/collections/content/blocks.ts`, límites y versiones en `packages/contracts/components-v1.ts` (todas en `schemaVersion` 1), validación de servidor en `apps/cms/src/editorial/components.ts`. Las instancias pertenecen a cada página y, por tanto, a un único sitio: editar un FAQ en un sitio no afecta a otro.

| Bloque (panel) | Tipo público v2 | Campos | Límites |
|---|---|---|---|
| `heading` · Encabezado | `heading` | nivel H2–H6, texto | texto ≤ 500 |
| `rich-text` · Texto enriquecido | `rich-text` | contenido Lexical | validación Lexical existente |
| `faq` · Preguntas frecuentes | `faq` | pregunta, respuesta | ≤ 30; 500 / 4000 |
| `governed-image` · Imagen | `image` | encabezado, medio gobernado del sitio | medio publicado al publicar |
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

## 5. Direcciones externas y vídeo

**El CMS nunca descarga una dirección editorial**; la validación es solo de forma.

- Enlaces externos (`validateExternalLink`): `https`, nombre de host público con punto, sin credenciales, puerto, IP, punto final, `localhost` ni sufijos internos (`.local`, `.internal`, `.intranet`, `.lan`, `.home`, `.corp`, `.localdomain`).
- Vídeo (`parseVideoUrl`): YouTube (`watch?v=` con un único `v`, `embed`, `shorts`, `live`, `youtu.be`) o Vimeo (`vimeo.com/<id>`, `player.vimeo.com/video/<id>`), con ruta canónica comprobada sobre el texto escrito (sin `..`, `%2e`, barras invertidas, dobles ni finales). Se publica solo `{ provider, videoId }`; la plantilla Next.js usa `youtube-nocookie.com` o `player.vimeo.com`.
- No se admite HTML ni `iframe` aportados por redactores.

## 6. Contratos públicos

- **v2** (`GET /public/v2/page?siteId&pathname`, especificación `packages/contracts/public-v2.openapi.json`, tipos y validador `packages/contracts/public-page-v2.ts`): reutiliza el núcleo de v1 (reserva de ruta, evento atestado, versión nativa exacta, huella, sitio activo, medios y enlaces disponibles) y proyecta componentes tipados. Mismos parámetros, lista de sitios permitidos (`PUBLIC_READ_SITE_IDS`), cabeceras `no-store`/`noindex` y errores que v1.
- **v1** queda congelado: una página unificada con componentes v2 o perfil `generic` responde **404** en v1 (no representable) y no aparece en sus listados. Las imágenes de páginas v2 se validan con la proyección v2 del mismo snapshot.

## 7. Pendiente (no implementado en esta entrega)

- Perfiles especializados con datos propios (tour, destino, experiencia, artículo) y su versionado; hasta entonces esos datos siguen en las colecciones heredadas (Configuración › Contenido heredado).
- Página de aterrizaje de categoría y reserva de rutas de categoría en `route_claims`.
- Reubicación atestada de rutas (`relocateRoutes`, diseño en ADR-007 §2.5) y migración M2–M5.
- Imágenes por dirección externa con lista de dominios permitidos por sitio.
- FK compuesta `(site_id, parent_id)` y protección SQL de reservas `previous`.
- Restricción de componentes por perfil en el servidor.
