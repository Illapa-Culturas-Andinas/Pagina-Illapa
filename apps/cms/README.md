# @platform/cms

CMS de la plataforma: Payload 3 + Next.js 16 sobre PostgreSQL 17. Arquitectura en [docs/ARQUITECTURA.md](../../docs/ARQUITECTURA.md); uso del panel en [docs/MANUAL.md](../../docs/MANUAL.md).

```text
src/
  payload.config.ts     configuración: colecciones, idiomas del panel, endpoints
  shared/               lo global: roles, sitio activo, idiomas y errores, rutas, actividad, límite de peticiones
  catalog/              catálogo de componentes: un archivo por tipo (campos y proyección)
  collections/          una carpeta por colección: pages, templates, sites, categories, media, redirects, users…
  public/               lectura pública: endpoints y proyección de página y de sitio
  inquiries/            consultas de la web, a través de la API
  admin/                interfaz propia del panel, por ámbito (sitio, páginas, plantillas, consultas, actividad)
  seed/                 administrador y contenido de demostración
  migrations/           esquema versionado (lo genera Payload)
test/                   reglas puras (unitarias) y recorrido de extremo a extremo
```

```sh
pnpm --filter @platform/cms dev               # puerto 3001
pnpm --filter @platform/cms migrate           # con el rol propietario del esquema
pnpm --filter @platform/cms seed              # administrador y contenido inicial (idempotente)
pnpm --filter @platform/cms generate:types    # tras cambiar colecciones
pnpm --filter @platform/cms migrate:create <nombre>
pnpm --filter @platform/cms test
```
