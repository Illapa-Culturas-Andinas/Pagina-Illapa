# Arquitectura multisitio de Illapa

## Propiedad de carpetas

| Responsabilidad | Propietario |
|---|---|
| Rutas Next.js | `apps/web/src/app` |
| Identidad técnica de mercado y variantes | `apps/web/src/sites` |
| Componentes compartidos | `apps/web/src/components` |
| Plantillas comunes (blog, tour, destino, categoría y home) | `apps/web/src/templates` |
| Composición por caso de uso | `apps/web/src/features` |
| Textos de interfaz | `apps/web/src/i18n` |
| Contenido editorial y SEO | `apps/cms` (modelos, workflow y rutas privadas TER-10) |
| APIs comerciales | `apps/api` cuando exista caso de uso |
| Despliegues separados por mercado | `infrastructure/deployment/markets` (por implementar) |

## Regla principal
**Compartir diseño base no implica compartir contenido editorial ni despliegue.**
La futura TourPage deberá componer contenido aprobado para un `siteId` específico. El identificador de sitio será independiente del idioma; varios sitios podrán compartir `en` sin compartir contenido.

## Variaciones
Blogs, tours, destinos y categorías: plantillas comunes. Home: variantes prediseñadas. Excepciones visuales solo mediante composición y casos justificados.
Evitar `if (locale === ...)` dispersos por los componentes. Centralizar la configuración de sitio y usar variantes tipadas.

## Arquitectura de releases
Se prevé un artefacto o build Next.js por mercado desde el mismo código, configurado y verificado por una identidad de sitio segura.
La configuración futura de Host debe rechazar orígenes no permitidos y los endpoints de contenido deben filtrar por sitio y estado publicado.
Cada release mantiene su versión, pruebas y rollback. El contenido compartido del CMS sigue siendo un punto de fallo y requiere estrategia de caché.

## Estado real
Las rutas actuales `/`, `/es/` y `/pt/` siguen disponibles en un solo proceso local, con `robots.txt` bloqueando indexación.
Solo existe la plantilla Home funcional; las demas siguen reservadas. No hay multi-frontend desplegado. Sites, membresias y cinco modelos editoriales estan en `main`. La lectura publica por ruta TER-13 esta solo en el candidato; la aceptacion y el consumo de Royer siguen pendientes.

## Orden de trabajo
1. Revisar ADR y decidir el nombre comercial inglés; ambos siguen pendientes.
2. Revisar e integrar el candidato con TER-11 y los endpoints TER-13 de contenido, listados y ajustes; validar los DTO con Royer antes del consumo real por Next.js.
3. Consumir los contratos de contenido publicado y validado en el adaptador frontend cuando Royer los acepte.
4. Implementar despliegues reales por sitio y aislamiento por host.
5. Validar SEO, Core Web Vitals, permisos, pruebas E2E y rollback antes de cualquier lanzamiento. No hay cambio de DNS aprobado.

El modelo editorial integrado (TER-10) contiene Destinations jerárquicos, Experiences, Tours, Articles y Pages (incluidos hubs/pilares), relaciones e índices de rutas internas. El candidato agrega `categories` y `tags` como taxonomías editoriales independientes, con slug y lectura de términos publicados; no reemplazan Destinations, Experiences ni los hubs comerciales de Pages. La arquitectura SEO/comercial y dominios definitivos dependen de TER-16/Marketing. Ver [capacidades y gates](./CMS_CAPABILITIES_AND_GATES.md).
