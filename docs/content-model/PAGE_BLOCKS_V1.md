# Contrato de bloques de Pages v1

> Estado del candidato (26/11/2026): `prose`, `selection`, `governed-image`, `hero`, `cta` y `gallery` tienen esquema nativo (migración `20261126_212926_ter13_public_contract`); la lectura publica por ruta los proyecta bajo `details.sections` mediante `apps/cms/src/public/projections.ts`. Cada imagen incluye URLs WebP que revalidan el snapshot y el medio en cada GET/HEAD. La aprobacion de Royer y los componentes consumidores siguen pendientes.

El contrato compartido esta en `packages/contracts/page-blocks-v1.ts`. En el candidato, `apps/cms/src/public/projections.ts` proyecta el snapshot publicado por ruta a `details.sections` y valida el DTO antes de responder. El contrato usa `schemaVersion: 1` en la respuesta completa. El consumidor Next.js aun requiere aceptacion de Royer.

El orden de estos bloques es **semántico y editorial**, no una composición visual. El CMS no ofrece canvas, posiciones, CSS, columnas arbitrarias ni simulación móvil/escritorio; Next.js decide plantillas, componentes y presentación. Los metadatos Lexical heredados (`format`, `indent`) pertenecen al texto enriquecido y tampoco habilitan controles de layout. El [diagnóstico editorial](DRAFT_DIAGNOSTICS.md) valida campos, referencias y medios sin renderizar estos bloques.

| Discriminante | Campos | Interpretación |
| --- | --- | --- |
| `prose` | `heading`, `body.root` | Encabezado y árbol Lexical limitado a párrafos, encabezados, citas, listas y contenido inline tipado. Los enlaces internos conservan la referencia al documento. |
| `governed-image` | `heading`, `image.title`, `image.alt`, `image.urls.original/card/hero` | Imagen gobernada vigente del mismo sitio; las URLs relativas no exponen ID ni hash y sus bytes se obtienen mediante GET/HEAD separado. |
| `selection` | `heading`, `items` | Selección ordenada de una o más referencias del mismo sitio. Cada referencia identifica colección y documento. |
| `hero` | `heading`, `text` opcional, `image` | Portada con una imagen gobernada. No incluye enlace: se compone con un bloque `cta`. |
| `cta` | `heading`, `text` opcional, `label`, `target` | Enlace a contenido interno publicado del mismo sitio. Sin URL externas, precios ni disponibilidad. Si el destino deja de estar disponible, la API omite el bloque. |
| `gallery` | `heading`, `items[]` (1–24) con `image` y `caption` opcional | Galería ordenada de imágenes gobernadas; cada una se solicita con `section` e `item`. |

El productor lee la versión exacta aprobada, conserva orden de bloques (un `cta` omitido no cambia el índice `section` de los demás) y relaciones publicadas del mismo sitio, y rechaza bloques desconocidos. La URL de imagen contiene una generación opaca del snapshot aprobado: editar, republicar o reordenar invalida la URL anterior. `GET/HEAD /public/v1/image` vuelve a verificar la ruta publicada, versión, sitio activo permitido, licencia, revisión Media vigente y ausencia de retirada. Conserva `no-store` y `noindex`; no usar el optimizador de Next ni CDN para estas URLs mientras no exista invalidación coordinada.

Solo Pages admite bloques en esta versión. Editar su orden o contenido crea otra revisión con su propia huella y exige aprobación independiente antes de publicar. Consulte la [guía de extensión](../../apps/cms/src/collections/content/README.md).
