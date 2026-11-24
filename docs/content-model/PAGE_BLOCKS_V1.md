# Contrato de bloques de Pages v1

La proyección para un futuro lector de contenido publicado tiene la forma `{ version: 1, sections: [...] }`. Los [tipos TypeScript independientes de Payload](../../packages/contracts/page-blocks-v1.ts) describen el contrato. Hoy el acceso al CMS sigue sujeto a membresía. La entrega pública y la resolución de referencias corresponden a TER-13.

| Discriminante | Campos | Interpretación |
| --- | --- | --- |
| `prose` | `heading`, `body.root` | Encabezado y árbol Lexical limitado a párrafos, encabezados, citas, listas y contenido inline tipado. Los enlaces internos conservan la referencia al documento. |
| `selection` | `heading`, `items` | Selección ordenada de una o más referencias del mismo sitio. Cada referencia identifica colección y documento. |

El futuro productor debe proyectar exclusivamente el snapshot publicado y aprobado, normalizar los identificadores a enteros positivos, omitir los identificadores técnicos de fila y emitir una lista vacía para páginas sin secciones. Debe conservar el orden de secciones, selecciones e hijos Lexical. Un lector v1 debe rechazar versiones o discriminantes desconocidos. Una referencia requiere resolución autorizada antes de mostrar contenido o crear un enlace.

Solo Pages admite bloques en esta versión. Editar su orden o contenido crea otra revisión con su propia huella y exige aprobación independiente antes de publicar. Consulte la [guía de extensión](../../apps/cms/src/collections/content/README.md).
