# CMS Illapa: estado del candidato

Corte: 26/11/2026. Candidatos: [PR #26](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/26) para CMS y [PR #27](https://github.com/Illapa-Culturas-Andinas/Pagina-Illapa/pull/27) para OpenAPI y cliente, dependiente de #26. Consultar el HEAD y los checks de ambos PR antes de usar esta página como evidencia. Los PR #10–25 están representados en #26 y no se fusionan por separado.

## Entregado en los candidatos

| Capacidad | Estado verificable |
| --- | --- |
| Aislamiento por sitio, versiones aprobadas, workflow editorial y rutas | Implementado en #26; la proyección pública usa la versión nativa exacta y su huella aprobada. |
| Medios | Variantes WebP gobernadas, retirada efectiva y PDF privado. La URL pública está ligada a la generación de la versión aprobada. |
| Listados | Siete modelos y filtros de categorías y etiquetas. Para contenido, la paginación cuenta rutas disponibles, valida versiones y medios en lotes de 50 y proyecta el DTO completo solo para elementos devueltos. |
| Editor administrativo | Campos y bloques definidos por código, metadatos seguros para el panel, selección de imagen/PDF según el uso y controles accesibles para reordenar. La prueba Playwright del HEAD debe pasar antes de aceptarlo. |
| Contrato #27 | OpenAPI, validador y cliente generado. El cliente coteja sitio, ruta, modelo y página, limita el plazo conjunto de cabeceras y cuerpo y aborta la descarga al vencerlo. |
| Docker y recuperación | Compose CMS con PostgreSQL; CI Linux comprueba migraciones, persistencia y recuperación de base y medios. |

## Límites y pendientes

- TER-13 sigue abierto. #27 propone medios por contenido, CTA de Tour, hijos de destino, hubs por relación, datos de términos, bloques `hero`/`cta`/`gallery` y marca por mercado; Royer no lo ha aceptado y las decisiones D1–D7 del [inventario](../content-model/ROYER_CONTRACT_INVENTORY.md) siguen abiertas.
- La página pública admite `page` de 1 a 100 y `limit` de 1 a 25. En la página 100, `truncated` distingue el corte de la ventana del final real. El recorrido de rutas disponibles crece con la profundidad de página y los medios retirados. Las mediciones locales están en [PUBLIC_READ_PERFORMANCE.md](../runbooks/PUBLIC_READ_PERFORMANCE.md): listados y ajustes saturan el pool con concurrencia 32. Categorías y etiquetas todavía usan OFFSET y el servicio no limita la tasa.
- Una versión completa admite como máximo 178 referencias de contenido y 20 ancestros para mantenerse dentro del límite de 200 rutas de la proyección pública. Los borradores pueden estar incompletos; el envío a revisión impone el límite. Se debe comprobar esta regla con PostgreSQL en el HEAD final.
- La navegación de ajustes proyecta destinos de forma secuencial. La respuesta tiene un plazo de 8 segundos, pero no acota la ocupación de recursos; falta política de caché e invalidación. Todas las respuestas públicas siguen `private, no-store` y `noindex`.
- Contacto, SEO, idioma, mercado y logotipo salen solo del snapshot publicado, con pruebas PostgreSQL de borrador frente a publicado. Su aceptación funcional sigue pendiente. No se suponen dominios, precios, disponibilidad ni equivalencias de idioma.
- TER-42 tiene en la rama `agent/illapa-ter42-declarative-publication` tipos y campos desde el panel, flujo editorial con políticas TER-44, exposición gobernada por versión y lectura pública `/public/v1/records` y `/public/v1/record` (contrato 1.1.0); sus decisiones pendientes están en [ADR-004](../adr/ADR-004-declarative-content.md) y su CI debe verificarse en el HEAD integrado. TER-43–44 conservan su propio estado. La extensión por código y los bloques de Pages no satisfacen por sí solos esos criterios. TER-37–41 requieren cierre funcional y revisión independiente.
- TER-33, TER-34 y TER-36 requieren gates operativos y de QA restantes. Docker Desktop Windows no se pudo ejecutar en este entorno; faltan prueba local Windows, restauración conjunta operativa y decisiones de RPO/RTO, retención, cifrado y staging.
- `apps/api` conserva su límite de negocio. TER-32 no se implementa como proxy de Payload. `apps/web` es de Royer y no forma parte de estos cambios.

## Gates de entrega

Cada HEAD final requiere typecheck, lint, build, pruebas unitarias, integración REST y Local API sobre PostgreSQL real, Playwright administrativo, validación OpenAPI, revisión cruzada independiente y CI exacto. El estado de Linear no se cierra sin esos resultados y aceptación funcional. Leonardo y ChatGPT gobiernan el merge final; estos PR permanecen Draft. El harness no debe contaminar el diff del producto.
