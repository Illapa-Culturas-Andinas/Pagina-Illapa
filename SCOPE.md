# SCOPE: Portada pública conectada al CMS

## Qué y por qué
Las portadas `/`, `/es/` y `/pt/` deben mostrar contenido real publicado en Payload, en lugar de depender únicamente de textos fijos. Esto permitirá comprobar que el flujo editorial llega al sitio público y administrar contenido e idiomas sin editar el frontend. La integración respetará la separación entre CMS, frontend y base de datos.

## Módulos involucrados
1. `apps/cms` — contrato público TER-13 de solo lectura para contenido publicado, filtrado por `siteId` y ruta, incluidas las alternativas de idioma disponibles.
2. `apps/web/src/adapters` — consumo del contrato público, caché y tratamiento de errores.
3. `apps/web/src/app` y `src/features/home` — obtención del título, resumen y SEO de cada portada.
4. `apps/web/src/templates/home` y `components/navigation` — presentación del contenido y selector de idiomas publicados.
5. Configuración y pruebas — conexión local, aislamiento por sitio, caché, fallback y publicación visible.

## NO incluye
- Renderizar `body`, `sections` o relaciones con otros contenidos.
- Rediseñar la portada ni integrar tours, artículos, destinos u otras rutas.
- Modificar el flujo editorial, migraciones o WordPress; tampoco habilitar campos localizados dentro de un mismo documento.
- Implementar dominios, despliegues, DNS o una estrategia de caché de producción.

## Decisiones y supuestos
- `/`, `/es/` y `/pt/` usarán respectivamente `illapa-en`, `illapa-es` y `illapa-pt`, cada uno con `primaryLocale` y una portada publicada independiente.
- Se mostrarán `title` como H1, `summary` como descripción y `seo.title`/`seo.description` como metadata. Las reglas de indexación actuales no cambian.
- El selector conservará las rutas actuales y mostrará solo idiomas con sitio activo y portada publicada.
- El endpoint será anónimo y de solo lectura; `apps/web` no accederá directamente a PostgreSQL ni importará internos del CMS.
- Se admite retraso por caché. **Supuesto adoptado:** TTL máximo de 60 segundos para la lectura pública; no se exige actualización instantánea tras publicar.
- Si falta la portada publicada o el CMS falla, se mantiene la vista técnica con `noindex`, se registra el error en servidor y ese idioma se oculta del selector.
