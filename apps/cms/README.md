# @illapa/cms — Payload central de Illapa

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL.

Un solo CMS de Illapa administrará sitios de distintos mercados, comenzando por inglés. La identidad de sitio será independiente del idioma. TERANDES tendrá su propio sistema totalmente independiente.

`Users`, `Media` y `Sites` están registradas. `content`, `taxonomy` y `editorial` siguen reservados, sin colecciones comerciales. Sites administra identidad, idioma, mercado, estado y dominios pendientes; no implementa contenido ni aislamiento editorial. La política y el bootstrap se explican en [Sites](src/collections/sites/README.md).

Para ejecutar en local: configurar `apps/cms/.env` desde `.env.example`, levantar la base local y ejecutar `pnpm --filter @illapa/cms dev`.

Antes de abrir a editores o producción son obligatorios: RBAC por sitio, separación autor/aprobador, aprobación de versión, medioteca gobernada y backups verificados.
Las migraciones de PostgreSQL deben versionarse; el frontend público nunca debe escribir directamente tablas del CMS.

Las migraciones versionadas y el aprovisionamiento fuera de banda se documentan en [Sites](src/collections/sites/README.md) y el [runbook PostgreSQL](../../docs/runbooks/POSTGRESQL.md). Ejecutar preflight antes de migrate sobre cualquier base existente. migrate:down inicial elimina datos y está restringido a ensayos desechables. test:integration exige PostgreSQL desechable vacío y CMS_TEST_REST_URL: REST es obligatorio junto con Local API. TER-8 fue integrado en `main` con CI de integración aprobado; esto no habilita producción ni los permisos editoriales de TER-9.
