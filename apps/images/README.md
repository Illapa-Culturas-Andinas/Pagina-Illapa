# @platform/images

Servicio de imágenes: las guarda, las redimensiona, las comprime en WebP y las sirve. Fastify, sin base de datos; los archivos están en su propio volumen. El porqué, en [la decisión 14](../../docs/adr/0014-servicio-de-imagenes.md).

| Archivo                                   | Qué hace                                                                             |
| ----------------------------------------- | ------------------------------------------------------------------------------------ |
| `src/server.ts`                           | Rutas y permisos                                                                     |
| `src/pipeline.ts`                         | De un archivo subido a sus versiones: enderezar, redimensionar, recortar y comprimir |
| `src/iloveimg.ts`                         | Cliente de iLoveIMG ([opcional](../../docs/integraciones/iloveimg.md))               |
| `src/squoosh.ts`, `src/squoosh.worker.ts` | Codificador WebP de Squoosh, en su propio hilo                                       |
| `src/storage.ts`                          | Archivos en disco: cada versión en WebP, sin el archivo que se subió                 |

- `POST /v1/images`: guarda una imagen (el archivo como `application/octet-stream`, hasta 25 MB). Con `?x=` y `?y=` (porcentajes), los recortes giran alrededor de ese punto. Devuelve su identificador y sus versiones. `422` si no es una imagen admitida.
- `DELETE /v1/images/:id`: la borra.
- `GET /<mercado>/<nombre>-<identificador>-<ancho>.webp` (un recorte, `-3x4-<ancho>`): pública. El nombre y el mercado no se comprueban.
- `GET /health`.

Las dos primeras solo aceptan órdenes firmadas por el CMS con `PLATFORM_TOKEN_SECRET`, ligadas al contenido exacto que envían.
