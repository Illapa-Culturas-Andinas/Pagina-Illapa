# @illapa/cms

CMS de la plataforma: Payload 3.93 + Next.js 16 sobre PostgreSQL 17. Arquitectura en [docs/ARQUITECTURA.md](../../docs/ARQUITECTURA.md); uso del panel en [docs/MANUAL.md](../../docs/MANUAL.md).

```text
src/
  payload.config.ts     configuración: colecciones, idiomas del panel, endpoints
  collections/          Pages, Categories, Templates, Media, Users, Sites, Activity
  content/              catálogo de componentes, composición por plantilla, rutas, enlace de vista previa
  access/               los dos roles y el sitio activo
  hooks/                actividad, sitio de cada documento, composición
  public/               lectura pública: proyección al contrato y endpoints
  admin/                piezas propias del panel (selector de sitio, actividad, etiquetas)
  seed/                 administrador y contenido inicial
  migrations/           esquema versionado (lo genera Payload)
test/                   reglas puras (unitarias) y recorrido de extremo a extremo
```

```sh
pnpm --filter @illapa/cms dev               # puerto 3001
pnpm --filter @illapa/cms migrate           # con el rol propietario del esquema
pnpm --filter @illapa/cms seed              # administrador y contenido inicial (idempotente)
pnpm --filter @illapa/cms generate:types    # tras cambiar colecciones
pnpm --filter @illapa/cms migrate:create <nombre>
pnpm --filter @illapa/cms test
```
