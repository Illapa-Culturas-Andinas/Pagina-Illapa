# @illapa/cms — Payload central de Illapa

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL 17. Node 24.22.1 y pnpm 11.28.11.

Registra Users, Media (administradores), Sites, site-memberships y las colecciones TER-10: Tours, Destinations, Experiences, Articles y Pages. Usa versiones exactas, aprobaciones independientes, rutas configurables y registro SQL transaccional.

El panel admite administradores vigentes y miembros con roles por sitio. Abra el menú → **Espacio editorial** (`/admin/editorial`) para crear/recuperar borradores, proponer rutas, relacionar contenido, revisar y publicar. Las escrituras nativas permanecen bloqueadas. Un administrador distinto debe conceder cada rol; no hay privilegios editoriales globales implícitos.

[Manual editorial, modelos, seguridad y handoff](../../docs/content-model/EDITORIAL_MODELS.md). [Matriz TER-9](../../docs/security/EDITORIAL.md). [PostgreSQL y recuperación](../../docs/runbooks/POSTGRESQL.md). [Docker Desktop local](../../infra/local/cms/README.md).

Los sitios en estado draft permiten preparar y revisar contenido. El estado active permite publicar y archived conserva la lectura con membresía y congela las escrituras. Las colecciones editoriales requieren membresía. TER-13 expone las portadas de los tres mercados mediante `GET /api/public/home?siteId=illapa-en&pathname=%2F`. Cada mercado usa su propia ruta editorial `/`. La respuesta incluye el sitio activo, la portada publicada con título, resumen y SEO, y los idiomas disponibles con sus rutas web. Una portada ausente se representa con `home: null`. La publicación de portadas usa las rutas web existentes y los dominios siguen pendientes de verificación.

Configuración local desde `.env.example`; `push: false` exige preflight y migraciones versionadas. No use down/reset sobre bases persistentes. Los down requieren identidad desechable ligada al OID/caducidad de TER-8.

```sh
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm --filter @illapa/cms db:preflight
pnpm --filter @illapa/cms migrate
```

Las pruebas de integración requieren bases desechables vacías y servidor REST real. `test:integration` conserva TER-8; `test:editorial` usa su config y base fixture TER-9. `test:content` requiere la base `illapa_ter10_test`; después, `test:panel` recorre el panel en Chromium (`pnpm --filter @illapa/cms exec playwright install chromium`). CI ejecuta las tres integraciones y conserva capturas del panel durante siete días. No ejecute estas suites sobre datos reales.
