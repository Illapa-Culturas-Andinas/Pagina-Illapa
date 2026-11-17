# ADR-001 — Monorepositorio independiente Illapa

**Estado:** propuesto para revisión (no mergeado).

## Contexto
Illapa se moderniza de forma independiente a TERANDES. La web actual tiene contenido en inglés, español y portugués. Requerimos gobierno editorial, frontend intercambiable y futuras integraciones de reviews.

## Decisión
Monorepositorio pnpm aislado:
- `apps/web`: Next.js público; datos por contrato, sin acceso a BD interna.
- `apps/cms`: Payload sobre Next.js, con PostgreSQL propio.
- `apps/api`: NestJS + Fastify, desacoplado; preparado para integraciones, sin conectores activos.
- `packages` e `infrastructure`: incorporación gradual cuando exista uso real.

## Alternativas
- Un solo Next.js + Payload: menos operaciones; acopla más el sitio público al CMS.
- Microservicios: no justificados sin requerimientos de escalado operativo.
- Monorepo conjunto TERANDES/Illapa: rechazado por independencia de proyectos.

## Consecuencias
Tres aplicaciones y procesos de build por mantener. Ventaja: el frontend público puede sustituirse conservando CMS y contratos de negocio, sujeto a pruebas de compatibilidad.

## Gates antes de producción
RBAC, aprobación editorial de versión exacta, validación de medios, auditoría SEO y URLs, contratos de contenido, pruebas de carga y recuperación.
