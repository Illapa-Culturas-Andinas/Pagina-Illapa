# Illapa — plataforma de gestión de contenido

CMS empresarial para administrar varios sitios, mercados e idiomas desde un único entorno, con contenido, configuración y permisos independientes por sitio. Nace para Illapa Culturas Andinas (sitios en inglés, español y portugués).

El CMS gobierna la estructura y el contenido; el frontend decide cómo se ve. No hay constructor visual.

## Arquitectura

| Servicio | Carpeta | Tecnología | Responsabilidad |
| --- | --- | --- | --- |
| CMS | `apps/cms` | Payload 3 + Next.js | Contenido, plantillas, usuarios, permisos y publicación |
| Web | `apps/web` | Next.js | Presentación, experiencia de usuario y SEO técnico de los tres sitios |
| API | `apps/api` | NestJS + Fastify | Lógica de negocio e integraciones externas |
| Base de datos | — | PostgreSQL 17 | Persistencia e integridad |

Los servicios se comunican solo por el contrato de `packages/contracts` (tipos en `content.ts`, OpenAPI en `openapi.json`). La web no importa código del CMS ni accede a PostgreSQL.

Cómo funciona, en una frase: un **catálogo global de componentes** (portada, itinerario, preguntas frecuentes…) se combina en **plantillas globales** (Home, Tour, Blog) que usan las **páginas** de cada sitio; la plantilla fija qué componentes hay y en qué orden, y cada página guarda sus propios datos. Detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md); uso del panel en [docs/MANUAL.md](docs/MANUAL.md).

## Puesta en marcha con Docker

Requiere Docker Engine con Compose. En Windows, Docker Engine corre dentro de WSL: ejecute los comandos en una terminal de WSL situada en esta carpeta.

1. Cree el archivo de entorno con secretos aleatorios propios (Git lo ignora):

   ```sh
   cp .env.example .env
   for v in POSTGRES_PASSWORD ILLAPA_DB_OWNER_PASSWORD ILLAPA_DB_APP_PASSWORD ILLAPA_DB_READONLY_PASSWORD ILLAPA_DB_API_PASSWORD PAYLOAD_SECRET INQUIRY_HASH_SECRET INQUIRY_ADMIN_TOKEN; do
     sed -i "s/^$v=$/$v=$(openssl rand -hex 32)/" .env
   done
   ```

2. Arranque la plataforma. La primera vez construye la imagen; en cada arranque aplica las migraciones antes de iniciar el CMS.

   ```sh
   docker compose up -d --build
   ```

3. Cree el administrador y el contenido inicial (los tres sitios, las plantillas Home, Tour y Blog y páginas de ejemplo). Es idempotente: si ya hay sitios, no toca nada.

   ```sh
   docker compose run --rm \
     -e ILLAPA_ADMIN_EMAIL=usted@ejemplo.com -e ILLAPA_ADMIN_PASSWORD='una-contraseña-larga' \
     cms pnpm --filter @illapa/cms seed
   ```

   Añada `-e ILLAPA_EDITOR_EMAIL=… -e ILLAPA_EDITOR_PASSWORD=…` para crear también un editor del sitio en español.

| Servicio | Dirección |
| --- | --- |
| CMS (panel) | http://localhost:3001/admin |
| Web | http://localhost:3000 (inglés), `/es/` y `/pt/` |
| API | http://localhost:3002/v1/health · recibe las consultas del formulario de la web |
| Sitemap | http://localhost:3000/sitemap.xml |

Compose crea cuatro contenedores (`postgres`, `cms`, `web`, `api`), uno temporal de migración y dos volúmenes: `illapa_pgdata` (las dos bases: la del CMS y la de la API) e `illapa_media` (imágenes subidas). PostgreSQL no publica ningún puerto.

Para que «¿Olvidó su contraseña?» envíe correos, defina `SMTP_HOST` (y `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`) en `.env`. Sin ellas no se envía nada.

```sh
docker compose ps                 # estado
docker compose logs -f cms        # registros
docker compose up -d --build      # aplicar cambios del código
docker compose down               # detener; los datos se conservan
docker compose down -v            # detener y BORRAR base de datos e imágenes
```

Respaldo de la base, con el rol de solo lectura: `docker compose exec -T postgres pg_dump -U illapa_readonly illapa_cms > respaldo.sql`. Las imágenes están en el volumen `illapa_media`.

## Desarrollo sin Docker

Node.js 24.22.1 y pnpm 11.28.11.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev:cms   # puerto 3001; necesita PostgreSQL y apps/cms/.env (ver apps/cms/.env.example)
pnpm dev:web   # puerto 3000
pnpm dev:api   # puerto 3002
```

| Comprobación | Comando |
| --- | --- |
| Estilo y tipos | `pnpm lint` · `pnpm typecheck` |
| Pruebas unitarias | `pnpm test` |
| Contrato OpenAPI | `pnpm openapi:validate` |
| Compilación | `pnpm build` |
| Extremo a extremo (plataforma en marcha y sembrada) | `node --test apps/cms/test/platform.integration.mjs` con las variables `ILLAPA_ADMIN_*` e `ILLAPA_EDITOR_*` |

Al cambiar una colección del CMS: `pnpm --filter @illapa/cms generate:types` y `pnpm --filter @illapa/cms migrate:create <nombre>`. El esquema solo cambia con migraciones versionadas.

## Estado

La web se sirve con `noindex` hasta aprobar dominios e indexación (`SITE_INDEXABLE=true` la abre). No hay despliegue de producción; `illapa.com` no se modifica.
