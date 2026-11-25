# Lectura pública del catálogo v1

Ambos endpoints requieren un `siteId` activo e incluido en `PUBLIC_READ_SITE_IDS`. Las respuestas, incluso los errores, llevan `Cache-Control: private, no-store, max-age=0` y `X-Robots-Tag: noindex, nofollow`. Los tipos y validadores para consumidores están en `public-catalog-v1.ts`.

## Listado

`GET /public/v1/listing?siteId=fixture&model=articles&category=historia&page=1&limit=10`

| Parámetro | Valores |
| --- | --- |
| `model` | `pages`, `tours`, `destinations`, `experiences`, `articles`, `categories`, `tags` |
| `page` | Entero positivo, comienza en 1. Máximo 100 (límite preventivo del OFFSET actual; no es una medición de rendimiento) |
| `limit` | Entero entre 1 y 25. Predeterminado 10 |
| `category`, `tag` | Slugs publicados del sitio. Opcionales para los cinco modelos de contenido. Al combinar ambos, se exige coincidencia con ambos |

El orden es ascendente por ruta o por slug, con intercalación PostgreSQL C. Cada respuesta incluye `schemaVersion`, `siteId`, `model`, `page`, `nextPage` e `items`. Cada página examina hasta `limit` candidatos. La retirada de un medio puede dejar la página parcial o vacía. El consumidor debe seguir `nextPage` hasta recibir `null`. En la página 100, `nextPage` es `null` aunque existan más candidatos: el catálogo público solo permite esta ventana de hasta 2500 posiciones por modelo y filtro. Este límite preventivo evita OFFSET arbitrario; las necesidades de catálogos mayores requieren paginación por cursor y medición antes de ampliar el contrato. Cada solicitud ve una instantánea consistente. Las publicaciones concurrentes pueden desplazar elementos entre solicitudes.

Los modelos de contenido entregan título, ruta y resumen. Los términos entregan título y slug. Los términos históricos requieren adoptar un slug mediante revisión y publicación antes de aparecer o funcionar como filtro.

## Ajustes y navegación

`GET /public/v1/settings?siteId=fixture`

Devuelve `schemaVersion`, `siteId`, `title`, `tagline` opcional y los arreglos ordenados `mainNavigation` y `footerNavigation`. Cada enlace contiene `label` y `pathname`. Un destino que pierde su disponibilidad pública desaparece de la navegación. Los ajustes deben tener una versión publicada.

## Errores

Los parámetros desconocidos, repetidos o mal formados producen HTTP 400. Un sitio desconocido, archivado o fuera de la lista permitida produce 404. La ausencia de ajustes publicados también produce 404. Un fallo de integridad o de servicio produce 503 con el sobre de error de la API pública v1.
