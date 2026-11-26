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

- TER-13 sigue abierto. TourPage carece de DTO aprobado para CTA, hero, galería y medios; faltan jerarquías y hubs de categorías/destinos, bloques de Home y páginas comerciales, y branding completo por mercado. Royer no ha aceptado el contrato.
- La página pública admite `page` de 1 a 100 y `limit` de 1 a 25. En la página 100 `nextPage` es `null` aun si existen más elementos. El recorrido de rutas disponibles crece con la profundidad de página y los medios retirados; faltan mediciones de consultas, latencia, bloqueos y publicación concurrente con fixtures representativos. Categorías y etiquetas todavía usan OFFSET.
- Una versión completa admite como máximo 178 referencias de contenido y 20 ancestros para mantenerse dentro del límite de 200 rutas de la proyección pública. Los borradores pueden estar incompletos; el envío a revisión impone el límite. Se debe comprobar esta regla con PostgreSQL en el HEAD final.
- La navegación de ajustes puede proyectar muchos destinos de forma secuencial. Falta plazo total del lado servidor, presupuesto medido y política de caché e invalidación; todas las respuestas públicas siguen `private, no-store` y `noindex`.
- #27 describe campos opcionales de contacto, SEO y locale en ajustes; su exposición y compatibilidad necesitan decisión explícita y fixture PostgreSQL con borrador frente a versión aprobada. No se suponen dominios, precios, disponibilidad ni equivalencias de idioma.
- TER-42–44 (esquemas declarativos administrables, vista previa integrada y workflows configurables) no están completos. La extensión por código y los tres bloques actuales de Pages no satisfacen por sí solos esos criterios. TER-37–41 requieren cierre funcional y revisión independiente.
- TER-33, TER-34 y TER-36 requieren gates operativos y de QA restantes. Docker Desktop Windows no se pudo ejecutar en este entorno; faltan prueba local Windows, restauración conjunta operativa y decisiones de RPO/RTO, retención, cifrado y staging.
- `apps/api` conserva su límite de negocio. TER-32 no se implementa como proxy de Payload. `apps/web` es de Royer y no forma parte de estos cambios.

## Gates de entrega

Cada HEAD final requiere typecheck, lint, build, pruebas unitarias, integración REST y Local API sobre PostgreSQL real, Playwright administrativo, validación OpenAPI, revisión cruzada independiente y CI exacto. El estado de Linear no se cierra sin esos resultados y aceptación funcional. Leonardo y ChatGPT gobiernan el merge final; estos PR permanecen Draft. El harness no debe contaminar el diff del producto.
