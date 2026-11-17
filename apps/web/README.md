# @illapa/web — una base de código para varios mercados

- `src/app`: routing Next.js.
- `src/sites`: identidad, estado y variantes técnicas por mercado.
- `src/templates`: estructuras compartidas para blog, tour, destino, categoría y portada.
- `src/components`: elementos reutilizables de interfaz.
- `src/features`: composición de casos de uso.
- `src/i18n`: mensajes de UI, no contenido editorial.
- `src/adapters`: integraciones futuras por contrato.

Estado real: preview de staging en `/`, `/es/` y `/pt/`, con `robots.ts` bloqueando indexación. En este PR se extrae la portada a una plantilla común y se añade un registro de mercados.

Objetivo posterior: desplegar el mismo código de `apps/web` por mercado con releases/rollback independientes; cada sitio consumirá solamente contenido aprobado para su identidad `siteId` desde Payload.

No está implementado aún el aislamiento por dominio ni la publicación de contenidos comerciales.
Consultar `docs/architecture/MULTI_MARKET.md`.
