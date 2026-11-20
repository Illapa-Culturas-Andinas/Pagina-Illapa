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
Solo existe la plantilla Home funcional; las demás plantillas están reservadas. No hay todavía multi-frontend desplegado. Payload registra Sites, membresías y cinco modelos editoriales con aislamiento por sitio, aprobación exacta y rutas privadas TER-10. El contrato público TER-13 y su consumo frontend siguen pendientes.

## Orden de trabajo
1. Revisar ADR y decidir el nombre comercial inglés; ambos siguen pendientes.
2. Sites ya está implementado como identidad administrativa; implementar ahora contenido y revisión editorial asociados a `siteId` (TER-9 y TER-10).
3. Exponer contratos de contenido publicado y validado.
4. Implementar despliegues reales por sitio y aislamiento por host.
5. Validar SEO, Core Web Vitals, permisos, pruebas E2E y rollback antes de cualquier lanzamiento. No hay cambio de DNS aprobado.

El futuro modelo editorial deberá admitir destinos, subdestinos, categorías, páginas pilar, hubs y clústeres temáticos con enlaces internos. Su esquema corresponde a TER-10.
