# Lectura pública del catálogo v1

Los endpoints de catálogo (`listing`, `settings` y `term`) requieren un `siteId` activo e incluido en `PUBLIC_READ_SITE_IDS`. Las respuestas, incluso los errores, llevan `Cache-Control: private, no-store, max-age=0` y `X-Robots-Tag: noindex, nofollow`. Los tipos y validadores para consumidores están en `public-catalog-v1.ts`.

## Listado

`GET /public/v1/listing?siteId=fixture&model=articles&category=historia&page=1&limit=10`

| Parámetro | Valores |
| --- | --- |
| `model` | `pages`, `tours`, `destinations`, `experiences`, `articles`, `categories`, `tags` |
| `page` | Entero positivo, comienza en 1. Máximo 100 (límite preventivo; no es una medición de rendimiento) |
| `limit` | Entero entre 1 y 25. Predeterminado 10 |
| `category`, `tag` | Slugs publicados del sitio. Opcionales para los cinco modelos de contenido. Al combinar ambos, se exige coincidencia con ambos |
| `related` | Ruta publicada, solo para modelos de contenido: documentos que la nombran en una relación o como `parent`. Se normaliza como `pathname`. Una ruta no disponible no coincide con nada |

El orden es ascendente por ruta o por slug, con intercalación PostgreSQL C. Cada respuesta incluye `schemaVersion`, `siteId`, `model`, `page`, `nextPage`, `truncated` e `items`. Para contenido, la posición de página cuenta solo documentos efectivamente disponibles: una ruta cuyo medio obligatorio fue retirado no ocupa una posición. El servidor recorre las rutas con una clave ordenada en lotes de 50, valida en conjunto las versiones aprobadas y la disponibilidad de medios, y proyecta el DTO completo solo para los elementos devueltos. Recorre hasta reunir `page × limit + 1` elementos disponibles o agotar las rutas; `nextPage` solo se anuncia cuando existe ese elemento adicional. Una página solicitada más allá del final devuelve `items: []` y `nextPage: null`. En la página 100, `nextPage` es `null`; `truncated: true` indica que hay más elementos fuera de la ventana expuesta y `truncated: false` indica el fin real. En las demás páginas `truncated` siempre es `false`. Este límite de 2500 elementos visibles por modelo y filtro no acota el número de candidatos examinados. La lectura pública comprueba un presupuesto de 8 segundos entre operaciones y antes de devolver, ajusta el plazo de cada consulta al tiempo restante con un máximo de 4 segundos y espera hasta 3 segundos por una conexión; al superar un plazo devuelve 503 sin caché. La respuesta 503 se emite al vencer el presupuesto aunque una operación ya iniciada no haya terminado; ese trabajo conserva sus plazos y su limpieza, por lo que el presupuesto acota el tiempo de respuesta y no la ocupación de recursos. Una página profunda puede dar 503 en lugar de una respuesta parcial. Hace falta medir latencia y consultas con un catálogo representativo antes de exposición pública amplia. Los términos conservan consulta ordenada con OFFSET porque no se filtran por disponibilidad de ruta. Cada solicitud ve una instantánea consistente. Las publicaciones concurrentes pueden desplazar elementos entre solicitudes.

Los modelos de contenido entregan título, ruta y resumen. Los términos entregan título, slug y `parent` (slug o `null`). Los términos históricos requieren adoptar un slug mediante revisión y publicación antes de aparecer o funcionar como filtro.

## Ajustes y navegación

`GET /public/v1/settings?siteId=fixture`

Devuelve `schemaVersion`, `siteId`, `title`, `tagline` opcional, `locale`, `market`, `logo` (anulable), `contact` y `seo` opcionales y los arreglos ordenados `mainNavigation` y `footerNavigation`. Cada enlace contiene `label` y `pathname`; los principales pueden llevar `children` (un nivel, hasta 25). Un destino que pierde su disponibilidad pública desaparece de la navegación y un padre no disponible oculta su submenú. Los ajustes deben tener una versión publicada. Colores, tipografías y composición no son ajustes del CMS: se deciden en código en `apps/web`.

Desde TER-40, la navegación ampliada se consume en [`/public/v2/settings`](../../docs/content-model/SITE_SETTINGS.md). El DTO v1 conserva sus campos y solo incluye enlaces internos compatibles.

## Término

`GET /public/v1/term?siteId=fixture&model=categories&slug=historia` entrega los datos de un término publicado para un hub (descripción, imagen, intención de indexación, ancestros e hijos). No le asigna URL ni autoriza indexación.

## Errores

Los parámetros desconocidos, repetidos o mal formados producen HTTP 400. Un sitio desconocido, archivado o fuera de la lista permitida produce 404. La ausencia de ajustes publicados también produce 404. Un fallo de integridad o de servicio produce 503 con el sobre de error de la API pública v1.
