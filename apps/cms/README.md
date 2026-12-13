# @illapa/cms

CMS central de la plataforma: Payload 3.93 + Next.js 16 sobre PostgreSQL 17. El contrato funcional vigente es la [especificación del MVP](../../docs/content-model/MVP-SPEC.md); el uso del panel está en el [manual editorial](../../docs/content-model/EDITORIAL_MANUAL.md).

## Qué gestiona

- **Usuarios y permisos:** cuentas, roles sobre capacidades del servidor, concesiones globales y membresías por sitio. El administrador global accede a todos los sitios; los demás, según sus concesiones.
- **Categorías:** jerarquías por sitio; la categoría principal determina la ruta de la página.
- **Páginas:** colección unificada con perfiles (tour, destino, artículo, declarativos…), plantilla y componentes propios.
- **Plantillas:** biblioteca global; un cambio publicado se propaga a las páginas vinculadas sin tocar su contenido.
- **Configuración por sitio:** identidad, navegación, contacto, SEO y políticas de publicación.
- **Medios:** biblioteca gobernada por sitio, con revisión y entrega privada.

La publicación puede ser supervisada (aprobación ligada a la versión exacta) o directa (si la política del sitio lo permite). Toda decisión queda auditada. La autorización se comprueba en REST, Local API y también en PostgreSQL: el servidor se ejecuta con el rol `illapa_app` y las migraciones con `illapa_owner` ([roles y frontera de confianza](../../docs/security/DATABASE_ROLES.md)).

## Lectura pública

El frontend consume solo `/public/v1/*` (compatibilidad) y `/public/v2/*` (modelo unificado) mediante los clientes de `packages/contracts`. Solo responden los sitios listados en `PUBLIC_READ_SITE_IDS`. Referencias: [v1](../../docs/content-model/TER-13-PUBLIC-V1.md), [v2](../../docs/content-model/TER-13-PUBLIC-V2.md) y [OpenAPI](../../docs/content-model/TER-13-OPENAPI.md).

## Comandos

Configuración local desde `.env.example`. El esquema solo cambia con migraciones versionadas (`push: false`).

```sh
pnpm --filter @illapa/cms dev              # servidor de desarrollo en el puerto 3001
pnpm --filter @illapa/cms db:preflight     # comprueba que la base admite migrar
pnpm --filter @illapa/cms migrate          # como illapa_owner
pnpm --filter @illapa/cms attestation:key  # instala la clave de atestación (tras migrar o restaurar)
pnpm --filter @illapa/cms admin:provision  # administrador inicial (ILLAPA_ADMIN_EMAIL y ILLAPA_ADMIN_PASSWORD)
pnpm --filter @illapa/cms generate:types   # tras cambiar colecciones
```

No ejecute `down` ni `reset` sobre bases persistentes: los `down` exigen una base desechable atestiguada ([runbook de PostgreSQL](../../docs/runbooks/POSTGRESQL.md)).

## Pruebas

- `pnpm --filter @illapa/cms test`: unitarias, sin base de datos.
- `test:*` (integración): requieren una base **desechable** vacía y un servidor del CMS en marcha; el flujo exacto de cada suite está en `.github/workflows/ci.yml`.
- `test:panel`: recorridos del panel con Playwright (`pnpm --filter @illapa/cms exec playwright install chromium`).

Nunca ejecute las suites de integración sobre datos reales.

## Extender el modelo

Componentes, campos y perfiles se registran en código: vea [`src/collections/content/README.md`](src/collections/content/README.md) y [`src/collections/editorial/EXTENSIONS.md`](src/collections/editorial/EXTENSIONS.md). Todo cambio persistido necesita tipos regenerados y una migración incremental probada en una base desechable.
