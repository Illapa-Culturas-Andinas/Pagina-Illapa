# Contrato de bloques de Pages v1

> Estado del candidato (24/11/2026): `prose`, `selection` y `governed-image` tienen esquema nativo; la lectura publica por ruta proyecta estos bloques bajo `details.sections` mediante `apps/cms/src/public/projections.ts`. La entrega binaria publica de imagen aun requiere autorizacion por snapshot. La aprobacion de Royer y los componentes consumidores siguen pendientes.

El contrato compartido esta en `packages/contracts/page-blocks-v1.ts`. En el candidato, `apps/cms/src/public/projections.ts` proyecta el snapshot publicado por ruta a `details.sections` y valida el DTO antes de responder. El contrato usa `schemaVersion: 1` en la respuesta completa. El consumidor Next.js aun requiere aceptacion de Royer.

| Discriminante | Campos | Interpretación |
| --- | --- | --- |
| `prose` | `heading`, `body.root` | Encabezado y árbol Lexical limitado a párrafos, encabezados, citas, listas y contenido inline tipado. Los enlaces internos conservan la referencia al documento. |
| `governed-image` | `heading`, `image.title`, `image.alt` | Imagen gobernada vigente del mismo sitio; la respuesta no incluye URL ni bytes. |
| `selection` | `heading`, `items` | Selección ordenada de una o más referencias del mismo sitio. Cada referencia identifica colección y documento. |

El productor lee la version exacta aprobada, conserva orden de bloques y relaciones publicadas del mismo sitio, y rechaza bloques desconocidos. La entrega binaria publica de imagen sigue pendiente de un contrato de autorizacion verificable por solicitud.

Solo Pages admite bloques en esta versión. Editar su orden o contenido crea otra revisión con su propia huella y exige aprobación independiente antes de publicar. Consulte la [guía de extensión](../../apps/cms/src/collections/content/README.md).
