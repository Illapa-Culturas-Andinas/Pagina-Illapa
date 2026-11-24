# @illapa/cms — Payload central de Illapa

TER-13 integra de forma optativa el bloque `governed-image` de Pages en el DTO público v1. Sólo proyecta título y alt de una imagen vigente; consulta `available_media` en cada lectura. No existe una URL pública de imagen ni PDF para este bloque. Consulte el [contrato público](../../docs/content-model/TER-13-PUBLIC-V1.md) antes de consumirlo.

Payload 3.93.0 + Next.js 16.3.3 + PostgreSQL 17. Node 24.22.1 y pnpm 11.28.11.

Registra Users, Media gobernada por sitio, Sites, site-memberships y las colecciones TER-10: Tours, Destinations, Experiences, Articles y Pages. Usa versiones exactas, aprobaciones independientes, rutas configurables y registro SQL transaccional. La Fase A de TER-13 añade [lectura pública de contenido v1](../../docs/content-model/TER-13-PUBLIC-V1.md) para cinco modelos; la integración de bloques y medios permanece bajo revisión. No hay redirecciones activas.

El panel admite administradores vigentes y miembros con roles por sitio. Abra el menú → **Espacio editorial** (`/admin/editorial`) para crear/recuperar borradores, proponer rutas, relacionar contenido, revisar y publicar. Las escrituras nativas permanecen bloqueadas. Un administrador distinto debe conceder cada rol; no hay privilegios editoriales globales implícitos.

[Manual editorial, modelos, seguridad y handoff](../../docs/content-model/EDITORIAL_MODELS.md). [Matriz TER-9](../../docs/security/EDITORIAL.md). [PostgreSQL y recuperación](../../docs/runbooks/POSTGRESQL.md). [Docker Desktop local](../../infra/local/cms/README.md).

Sitios draft permiten preparar/revisar; active permite publicación privada; archived conserva lectura con membresía y congela la edición. Un publicador del sitio puede registrar la retirada de un medio publicado por motivos de derechos. Publicar no verifica dominios ni activa URLs públicas. No se habilitan campos editoriales localizados. Consulte el [manual de medios](../../docs/content-model/MEDIA.md) para cargas, revisión independiente y entrega privada.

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

Las pruebas de integración requieren bases desechables vacías y servidor REST real. `test:integration` conserva TER-8; `test:editorial` usa su config y base fixture TER-9. `test:content` requiere la base `illapa_ter10_test` y un directorio privado vacío y exclusivo, con el mismo `ILLAPA_MEDIA_DIR` en el servidor y la suite; después, `test:panel` recorre el panel en Chromium (`pnpm --filter @illapa/cms exec playwright install chromium`). CI ejecuta las tres integraciones y conserva capturas del panel durante siete días. No ejecute estas suites sobre datos reales.
