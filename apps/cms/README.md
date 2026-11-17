# @illapa/cms — Payload central de Illapa

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL.

Un solo CMS de Illapa administrará sitios de distintos mercados, comenzando por inglés. La identidad de sitio será independiente del idioma. TERANDES tendrá su propio sistema totalmente independiente.

En `src/collections/sites`, `content`, `taxonomy` y `editorial` se reservaron módulos de modelo; **todavía no son colecciones registradas**.
Actualmente solo están configuradas `Users` y `Media`, sin flujos completos de permisos ni aprobación.

Para ejecutar en local: configurar `apps/cms/.env` desde `.env.example`, levantar la base local y ejecutar `pnpm --filter @illapa/cms dev`.

Antes de abrir a editores o producción son obligatorios: identidad por sitio, RBAC, separación autor/aprobador, aprobación de versión, medioteca gobernada, migraciones y backups verificados.
Las migraciones de PostgreSQL deben versionarse; el frontend público nunca debe escribir directamente tablas del CMS.
