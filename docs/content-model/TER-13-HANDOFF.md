# Handoff CMS para Royer y secuencia backend

> **Archivo histórico del PR #10.** El ejemplo `/proposed/` y el DTO con `contractVersion` son una propuesta descartada como contrato vigente. El candidato PR #26 implementa `/public/v1/content`, `/public/v1/listing`, `/public/v1/settings` y `GET/HEAD /public/v1/image`. Consulte [el contrato de contenido actual](./TER-13-PUBLIC-V1.md), [el catálogo actual](../../packages/contracts/public-catalog-v1.md) y [el estado del candidato](../architecture/CMS_RELEASE_CANDIDATE_STATUS.md). La aceptación del DTO por Royer sigue pendiente; este texto histórico no debe usarse para integrar TER-27.

## Hechos disponibles en el CMS privado

- Las colecciones `tours`, `destinations`, `experiences`, `articles` y `pages` tienen identidad, `site`, `pathname`, SEO y revisiones editoriales. El contenido publicado procede del snapshot aprobado. Un sitio puede tener idioma principal `en`, `es` o `pt`; el contenido de esas cinco colecciones es independiente por sitio, no traducido campo por campo.
- `mediaReferences` contiene una relación `asset` a una revisión Media publicada del mismo sitio y un uso `gallery`, `social` o `document`. El ID de esa relación queda dentro del snapshot aprobado. La carga nueva guarda título y alt por idioma en la revisión inmutable.
- `resolvePublishedRoute(req, siteId, pathname)` es un resolver **interno autenticado**. `publishedMediaURLs(payload, user, siteId, assetId)` devuelve rutas **privadas** `/assets/<revision>/<variant>` tras comprobar publicación, sitio y membresía. Cada GET y HEAD vuelve a autorizar. Estas rutas no son URLs públicas para Next.js ni para visitantes anónimos.
- El registro de rutas conserva rutas anteriores sin servirlas ni crear redirecciones. `indexIntent` existe como dato editorial; no activa indexación, canonical, hreflang ni un dominio.

## Contrato público v1 propuesto para TER-13

La forma siguiente es ilustrativa para revisión con Royer. TER-13 debe fijar nombres, tipos, endpoint, autenticación entre servicios, compatibilidad y pruebas antes de declararla estable.

```json
{
  "contractVersion": "1",
  "siteId": "english-site-example",
  "locale": "en",
  "pathname": "/example/",
  "content": {
    "type": "tours",
    "id": "123",
    "approvedVersion": "456",
    "title": "Fixture title",
    "summary": "Fixture summary",
    "body": { "root": {} },
    "seo": { "title": "Fixture SEO title", "description": "Fixture description", "indexIntent": "noindex" },
    "media": [{ "id": "789", "usage": "gallery", "alt": "Fixture alt", "variants": { "card": "/proposed/v1/media/789/card", "hero": "/proposed/v1/media/789/hero" } }],
    "links": [{ "type": "destinations", "id": "321", "pathname": "/destination/" }]
  }
}
```

Una retirada en TER-11 hace que `publishedMediaURLs` devuelva `null` aun para un ID en un snapshot publicado. Omita la variante retirada y conserve la referencia histórica. Las URL privadas emitidas anteriormente vuelven a comprobar la autorización en GET y HEAD. Una revisión sustituta requiere otra aprobación del contenido para cambiar esa referencia.

El ejemplo usa datos ficticios. `/proposed/` es solo un marcador de diseño y no una ruta activa. El DTO debe proyectar campos permitidos por tipo de colección y resolver enlaces internos por identidad a rutas publicadas del mismo sitio. No debe exponer hashes de almacenamiento, evidencia de derechos, actores, estados de borrador, versiones no aprobadas ni IDs de membresía. Para documentos, el diseño de entrega y revisión adicional de PDF debe aprobarse antes de emitir una URL anónima.

## Decisiones y pruebas de TER-13

1. Definir identidad confiable de sitio y consumidor, política de acceso anónimo y correspondencia explícita con el despliegue Next.js. Nunca inferir `siteId` de un `Host` no verificado.
2. Versionar DTO y errores: `404` uniforme para ruta ausente, sitio inactivo o contenido no publicado; `400` para entrada malformada; `503` para dependencia CMS no disponible. Fijar esquema de error y compatibilidad aditiva.
3. Leer solo el snapshot publicado, con `overrideAccess: false` cuando rija la autorización Payload. Resolver relaciones y medios del mismo sitio; un destino retirado no genera enlace o URL. Probar carreras de publicación, retirada y revocación.
4. Definir caché por sitio, pathname y versión aprobada. Invalidar ante nueva publicación, cambio de ruta o retirada del sitio/medio. Probar que una respuesta antigua no sirva contenido retirado; fijar TTL y comportamiento ante fallo del CMS.
5. Definir conversión segura de Lexical a datos renderizables; preservar estructura sin HTML arbitrario. Decidir canonical, hreflang, sitemap y 301 únicamente en sus tareas y con dominios/parejas equivalentes aprobados. Mantener `noindex` mientras no exista esa autorización.
6. Publicar ejemplos reales de cada uno de los cinco tipos, JSON Schema o tipos generados, tabla de cambios y tests de contrato compartidos con Royer. El adaptador de TER-27 empieza después de este gate.

## Orden y gates de continuación

| Tarea | Preparación y propiedad | Gate para implementación o cierre |
| --- | --- | --- |
| TER-13 | CMS/API pública de solo lectura, DTO v1, medios y rutas; base posterior a la revisión de TER-11 | Aprobar contrato con Royer; seguridad de entrega anónima, aislamiento y CI del HEAD antes de PR dependiente |
| TER-33 | Infraestructura de staging, TLS, secretos, migraciones y backup/restore; puede preparar runbooks en paralelo en archivos de operación separados | Staging autorizado; restauración real en clon, health checks y plan de rollback antes de desplegar |
| TER-34 | Matriz QA backend, REST/Local API, publicación y recuperación; fixtures pueden prepararse sin editar TER-13 | Ejecutar contra TER-13 integrado y staging recuperable; Linear la marca bloqueada por TER-13 |
| TER-36 | Verificar Docker Desktop en Windows y persistencia local existente; no reabrir el trabajo ya en `main` | Conciliar su estado Linear `In Review` con evidencia y revisión humana; no borrar volúmenes |
| TER-32 | API comercial de consultas en `apps/api`, contrato con formulario TER-28 de Royer; diseño puede avanzar en paralelo | Acordar destino de Ventas, antiabuso, retención y pruebas de entrega antes de conectar UI |

TER-33, el diseño de TER-32 y los casos de prueba de TER-34 pueden prepararse en paralelo si usan archivos propios y no fijan un DTO TER-13 aún propuesto. Ningún PR dependiente de TER-11 se abre hasta aprobar contrato y base. La aprobación final, merge, staging productivo y cambios de Linear corresponden a Leonardo.
