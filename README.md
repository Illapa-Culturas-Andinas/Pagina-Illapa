# Illapa — plataforma de gestión de contenido

CMS empresarial para administrar varios sitios, mercados e idiomas desde un único entorno, con contenido, configuración y permisos independientes por sitio. Nace para Illapa Culturas Andinas (sitios en inglés, español y portugués) y es independiente de TERANDES.

El CMS gobierna la estructura y el contenido; el frontend decide cómo se ve. No hay constructor visual.

## Arquitectura

| Servicio | Carpeta | Tecnología | Responsabilidad |
| --- | --- | --- | --- |
| CMS | `apps/cms` | Payload 3 + Next.js | Contenido, plantillas, usuarios, permisos y gobierno editorial |
| Web | `apps/web` | Next.js | Presentación, experiencia de usuario y SEO técnico de los tres sitios |
| API | `apps/api` | NestJS + Fastify | Lógica de negocio e integraciones externas |
| Base de datos | — | PostgreSQL 17 | Persistencia, integridad y autorización en la propia base |

Los servicios se comunican solo mediante los contratos versionados de `packages/contracts` (OpenAPI 3.1 y clientes generados). La web no importa código del CMS ni accede a PostgreSQL.

```text
apps/cms            CMS (Payload)
apps/web            sitios públicos (Next.js)
apps/api            servicios e integraciones (NestJS)
packages/contracts  contratos públicos v1 y v2, y sus clientes
infrastructure      roles de PostgreSQL
tools/ops           respaldo, verificación y restauración
docs                decisiones (ADR), modelo de contenido, seguridad y runbooks
```

## Puesta en marcha con Docker

Requiere Docker Engine con Compose. En Windows, Docker Engine corre dentro de WSL: ejecute los comandos en una terminal de WSL situada en esta carpeta.

1. Cree el archivo de entorno con secretos aleatorios propios (Git lo ignora):

   ```sh
   cp .env.example .env
   for v in POSTGRES_PASSWORD ILLAPA_DB_OWNER_PASSWORD ILLAPA_DB_APP_PASSWORD ILLAPA_DB_READONLY_PASSWORD PAYLOAD_SECRET ILLAPA_ATTESTATION_KEY; do
     sed -i "s/^$v=$/$v=$(openssl rand -hex 32)/" .env
   done
   ```

2. Arranque la plataforma. La primera vez construye la imagen; en cada arranque aplica las migraciones antes de iniciar el CMS.

   ```sh
   docker compose up -d --build
   ```

3. Cree el administrador inicial (solo funciona mientras no exista ningún usuario; contraseña de 20 caracteres o más):

   ```sh
   docker compose run --rm -e ILLAPA_ADMIN_EMAIL=usted@ejemplo.com -e ILLAPA_ADMIN_PASSWORD='una-contraseña-larga-y-única' cms pnpm --filter @illapa/cms admin:provision
   ```

| Servicio | Dirección |
| --- | --- |
| CMS (panel) | http://localhost:3001/admin |
| Web | http://localhost:3000 (inglés), `/es/` y `/pt/` |
| API | http://localhost:3002/v1/health |

Compose crea cuatro contenedores (`postgres`, `cms`, `web`, `api`), uno temporal de migración y dos volúmenes: `illapa_pgdata` (base de datos) e `illapa_media` (archivos subidos). PostgreSQL no publica ningún puerto.

```sh
docker compose ps                 # estado
docker compose logs -f cms        # registros
docker compose up -d --build      # aplicar cambios del código
docker compose down               # detener; los datos se conservan
docker compose down -v            # detener y BORRAR base de datos y medios
```

Los sitios (`illapa-en`, `illapa-es`, `illapa-pt`) se crean desde el panel. Para que «Ver» y la vista previa funcionen, registre en cada sitio la URL del frontend `http://localhost:3000`.

## Desarrollo sin Docker

Node.js 24.22.1 y pnpm 11.28.11.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm dev:cms   # puerto 3001; necesita PostgreSQL y apps/cms/.env (ver apps/cms/.env.example)
pnpm dev:web   # puerto 3000
pnpm dev:api   # puerto 3002
```

Comprobaciones: `pnpm lint`, `pnpm typecheck`, `pnpm test` y `pnpm build`. Las pruebas de integración y de panel del CMS se describen en [`apps/cms/README.md`](apps/cms/README.md).

## Documentación

- [Especificación del MVP del CMS](docs/content-model/MVP-SPEC.md) y [manual editorial](docs/content-model/EDITORIAL_MANUAL.md).
- [Límites entre servicios](docs/architecture/BOUNDARIES.md) y [estrategia multi-mercado](docs/architecture/MULTI_MARKET.md).
- [Decisiones de arquitectura (ADR)](docs/adr).
- [Seguridad](docs/security): roles de PostgreSQL, autoridad editorial e identidad.
- [Runbooks](docs/runbooks): PostgreSQL, respaldo y recuperación, publicación directa.
- [SEO internacional](docs/seo/INTERNATIONAL.md).

## Estado

El frontend se sirve con `noindex`. Dominios, indexación, canonicals, hreflang y despliegues de producción están pendientes de aprobación; `illapa.com` no se modifica ni se migra su contenido.
