# @illapa/cms — Payload central de Illapa

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL.

Un solo CMS de Illapa administrará sitios de distintos mercados, comenzando por inglés. La identidad de sitio será independiente del idioma. TERANDES tendrá su propio sistema totalmente independiente.

`Users`, `Media` y `Sites` están registradas. `content`, `taxonomy` y `editorial` siguen reservados, sin colecciones comerciales. Sites administra identidad, idioma, mercado, estado y dominios pendientes; no implementa contenido ni aislamiento editorial. La política y el bootstrap se explican en [Sites](src/collections/sites/README.md).

Para ejecutar en local: configurar `apps/cms/.env` desde `.env.example`, levantar la base local y ejecutar `pnpm --filter @illapa/cms dev`.

Antes de abrir a editores o producción son obligatorios: RBAC por sitio, separación autor/aprobador, aprobación de versión, medioteca gobernada y backups verificados.
Las migraciones de PostgreSQL deben versionarse; el frontend público nunca debe escribir directamente tablas del CMS.

La migración inicial versionada está en `src/migrations`. En una base de prueba limpia: `pnpm --filter @illapa/cms migrate` aplica el esquema; `pnpm --filter @illapa/cms exec payload migrate:down` lo revierte. `pnpm --filter @illapa/cms test:integration` exige PostgreSQL limpio y prueba bootstrap, unicidad, validación y Local API. Con `CMS_TEST_REST_URL=http://127.0.0.1:3001` y el servidor CMS iniciado, también prueba REST. `pnpm test` ejecuta los tests de políticas del CMS junto con los demás paquetes.
