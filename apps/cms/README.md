# @illapa/cms — Payload central de Illapa

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL.

Un solo CMS de Illapa administrará sitios de distintos mercados, comenzando por inglés. La identidad de sitio será independiente del idioma. TERANDES tendrá su propio sistema totalmente independiente.

`Users`, `Media`, `Sites` y `site-memberships` están registradas. TER-9 incorpora membresías por sitio y una fábrica editorial reutilizable, con aprobación de versión nativa y publicación transaccional. No hay colecciones comerciales ni contratos públicos. La política administrativa y el bootstrap se explican en [Sites](src/collections/sites/README.md); los permisos, transiciones y límites editoriales, en [Seguridad editorial](../../docs/security/EDITORIAL.md).

El ciclo de vida de Sites limita el workflow: `draft` permite preparar/revisar sin publicar; `active` permite publicar bajo aprobación; `archived` permite lectura con membresía y congela las acciones editoriales. Ninguno activa dominios o rutas públicas. Campos localizados y compuestos siguen requiriendo una ampliación posterior del contrato.

Para ejecutar en local: configurar `apps/cms/.env` desde `.env.example`, levantar la base local y ejecutar `pnpm --filter @illapa/cms dev`.

Antes de abrir a editores o producción faltan la integración de modelos TER-10, contratos TER-13, interfaz editorial, medioteca gobernada y validación operativa de backups/secretos. El Admin Panel continúa limitado a administradores globales.
Las migraciones de PostgreSQL deben versionarse; el frontend público nunca debe escribir directamente tablas del CMS.

Las migraciones versionadas y el aprovisionamiento fuera de banda se documentan en [Sites](src/collections/sites/README.md) y el [runbook PostgreSQL](../../docs/runbooks/POSTGRESQL.md). Ejecutar preflight antes de migrate sobre cualquier base existente. Los down eliminan datos/garantías y están restringidos a ensayos desechables. `test:integration` exige PostgreSQL desechable vacío, `CMS_TEST_REST_URL` y `CMS_TEST_LOG_FILE`. `test:editorial` usa su propia base/configuración fixture y servidor REST real; ver el job obligatorio `editorial-integration` en CI. Ambos ejercitan Local API y REST. Ninguno habilita producción.
