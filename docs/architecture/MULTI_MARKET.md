# Arquitectura multisitio de Illapa

## Propiedad de carpetas

| Responsabilidad | Propietario |
|---|---|
| Rutas Next.js | `apps/web/src/app` |
| Identidad técnica de mercado y variantes | `apps/web/src/sites` |
| Componentes compartidos | `apps/web/src/components` |
| Plantillas de presentación compartidas | `apps/web/src/templates` |
| Composición por caso de uso | `apps/web/src/features` |
| Textos de interfaz | `apps/web/src/i18n` |
| Contenido, composición editorial vinculada y ajustes por sitio | `apps/cms` |
| APIs comerciales | `apps/api` cuando exista caso de uso |
| Despliegues separados por mercado | `infrastructure/deployment/markets` (por implementar) |

## Regla principal
**Compartir diseño base no implica compartir contenido editorial ni despliegue.**
Cada lectura pública se limita al `siteId` de la solicitud y a contenido publicado autorizado. El identificador de sitio es independiente del idioma. Varios sitios pueden compartir `en` con contenido, permisos y configuración propios.

## Variaciones
La candidata modela tours, destinos y artículos con Páginas, categorías y perfiles de datos. El CMS decide la composición editorial y puede vincular una plantilla global con slots estables. Next.js presenta los componentes publicados con renderizadores compartidos y variantes tipadas. Home usa variantes prediseñadas.
Evitar `if (locale === ...)` dispersos por los componentes. Centralizar la configuración de sitio y usar variantes tipadas.

## Arquitectura de releases
Se prevé un artefacto o build Next.js por mercado desde el mismo código, configurado y verificado por una identidad de sitio segura.
La configuración futura de Host debe rechazar orígenes no permitidos y los endpoints de contenido deben filtrar por sitio y estado publicado.
Cada release mantiene su versión, pruebas y rollback. El contenido compartido del CMS sigue siendo un punto de fallo y requiere estrategia de caché.

## Estado real
Las rutas `/`, `/es/` y `/pt/` comparten un proceso en desarrollo y se mantienen en **noindex**. Home es la plantilla pública disponible en ese recorrido. La activación de dominios y despliegues por mercado sigue pendiente.

`main` incorpora la estabilización del [PR #28](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/28). El [PR #29](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/29), en borrador y con base en `main`, contiene la candidata unificada pendiente de aceptación. El [ADR-007](../adr/ADR-007-unified-editorial-model.md) define Páginas y categorías, el [ADR-008](../adr/ADR-008-authorization-and-publication.md) define capacidades y publicación y el [ADR-009](../adr/ADR-009-linked-templates-and-composition.md) define plantillas vinculadas. TER-13 conserva v1 para compatibilidad y expone el modelo unificado en v2. La aceptación del candidato y el consumo del nuevo contrato por Next.js se verifican por separado.

## Orden de trabajo
1. Verificar el CMS sobre el SHA final de la candidata y revisar con el equipo frontend los DTO que consume Next.js.
2. Confirmar identidad comercial y dominios con TER-16 y Marketing antes de preparar despliegues por sitio y aislamiento por host.
3. Validar SEO, Core Web Vitals, permisos, pruebas E2E y recuperación antes del lanzamiento. Los candidatos a dominio, DNS, canonicals, hreflang y redirecciones permanecen pendientes de autorización. Véase [SEO internacional](../seo/INTERNATIONAL.md).
