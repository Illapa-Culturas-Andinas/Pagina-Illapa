# Plataforma de gestión de contenido multi-sitio

CMS empresarial para administrar varios sitios, mercados e idiomas desde un único entorno, con contenido, configuración y permisos independientes por sitio. Su primer uso es Illapa Culturas Andinas (sitios en inglés, español y portugués); el código no nombra a ninguna empresa: marca, sitios y contenido son configuración y datos.

El CMS gobierna la estructura y el contenido; el frontend decide cómo se ve. No hay constructor visual.

## Arquitectura

| Servicio      | Carpeta       | Tecnología          | Responsabilidad                                                                              |
| ------------- | ------------- | ------------------- | -------------------------------------------------------------------------------------------- |
| CMS           | `apps/cms`    | Payload 3 + Next.js | Contenido, plantillas, usuarios, permisos y publicación                                      |
| Web           | `apps/web`    | Next.js             | Presentación y SEO técnico. **Un despliegue por mercado** (mismo código, distinto `SITE_ID`) |
| API           | `apps/api`    | NestJS + Fastify    | Consultas de la web e integraciones, con su propia base de datos                             |
| Imágenes      | `apps/images` | Fastify + Squoosh   | Guardar, redimensionar, comprimir en WebP y servir las imágenes                              |
| Base de datos | —             | PostgreSQL 17       | Persistencia; una base para el CMS y otra para la API                                        |

Los servicios se comunican solo por los contratos de `packages/contracts` (tipos en `content.ts`, OpenAPI en `openapi.json` e `inquiry-v1.openapi.json`). Lo que usan varias aplicaciones vive en `packages/kernel`; ninguna aplicación importa código de otra, y el CI lo comprueba. La web no accede a PostgreSQL.

Un **catálogo global de componentes** se combina en **plantillas globales** (Home, Tour, Blog…) que usan las **páginas** de cada sitio: la plantilla fija qué componentes hay y en qué orden, y cada página guarda sus propios datos. Detalle en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md); uso del panel en [docs/MANUAL.md](docs/MANUAL.md); operación, respaldos y despliegue en [docs/OPERACION.md](docs/OPERACION.md); traspaso del contenido de WordPress en [docs/MIGRACION.md](docs/MIGRACION.md); datos personales y plazos en [docs/RETENCION.md](docs/RETENCION.md); decisiones en [docs/adr/](docs/adr/README.md) e integraciones en [docs/integraciones/](docs/integraciones/README.md).

## Puesta en marcha con Docker

Requiere Docker Engine con Compose. En Windows, Docker Engine corre dentro de WSL: ejecute los comandos en una terminal de WSL situada en esta carpeta.

1. Cree el archivo de entorno con secretos aleatorios propios (Git lo ignora):

   ```sh
   cp .env.example .env
   for v in POSTGRES_PASSWORD DB_OWNER_PASSWORD DB_APP_PASSWORD DB_READONLY_PASSWORD DB_API_PASSWORD PAYLOAD_SECRET INQUIRY_HASH_SECRET PLATFORM_TOKEN_SECRET REVALIDATE_SECRET; do
     sed -i "s/^$v=$/$v=$(openssl rand -hex 32)/" .env
   done
   ```

2. Arranque la plataforma. La primera vez construye la imagen; en cada arranque aplica las migraciones antes de iniciar los servicios.

   ```sh
   docker compose up -d --build
   ```

3. Cree el administrador y el contenido inicial (los tres sitios, las plantillas y páginas de ejemplo). Es idempotente: si ya hay sitios, no toca nada.

   ```sh
   docker compose run --rm \
     -e SEED_ADMIN_EMAIL=usted@ejemplo.com -e SEED_ADMIN_PASSWORD='una-contraseña-larga' \
     cms pnpm seed
   ```

Cada pieza corre en su contenedor, como lo hará en producción; aquí cada mercado tiene un puerto en lugar de un dominio:

| Contenedor | Dirección local                 | En producción                    |
| ---------- | ------------------------------- | -------------------------------- |
| `cms`      | http://localhost:3001/admin     | dominio del panel                |
| `web-en`   | http://localhost:3000           | dominio del mercado en inglés    |
| `web-es`   | http://localhost:3003           | dominio del mercado en español   |
| `web-pt`   | http://localhost:3004           | dominio del mercado en portugués |
| `api`      | http://localhost:3002/v1/health | dominio de la API                |
| `images`   | http://localhost:3005/health    | dominio de las imágenes          |
| `postgres` | sin puerto publicado            | red interna                      |
| `backup`   | —                               | respaldos programados            |

Volúmenes: `platform_pgdata` (las dos bases), `platform_media` (imágenes guardadas en el CMS), `platform_images` (las de su servicio) e `platform_backups` (respaldos).

```sh
docker compose ps                 # estado
docker compose logs -f cms        # registros
docker compose up -d --build      # aplicar cambios del código
docker compose down               # detener; los datos se conservan
docker compose down -v            # detener y BORRAR bases, imágenes y respaldos
```

### Para pasar a dominios reales

Ponga delante un proxy con HTTPS y cambie en `.env` las direcciones públicas: `CMS_PUBLIC_URL`, `API_PUBLIC_URL` e `WEB_URL_EN/ES/PT`; después actualice la «Dirección pública» de cada sitio en el panel. Con `CMS_PUBLIC_URL` en `https://` la cookie de sesión pasa a ser segura. `SITE_INDEXABLE=true` abre la indexación de todos los mercados; `SITE_INDEXABLE_EN/ES/PT`, la de uno solo.

Para que las imágenes que se suban vayan a su servicio, defina `IMAGES_PUBLIC_URL` (en local, `http://localhost:3005`). Pasos en [docs/OPERACION.md](docs/OPERACION.md#servicio-de-imágenes).

### Correo

Defina `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` para que «¿Olvidó su contraseña?» envíe su enlace, e `INQUIRY_NOTIFY_TO` para que ventas reciba un correo por cada consulta de la web. Sin `SMTP_HOST` no se envía nada. El libro de reclamaciones usa el mismo servidor para enviar al consumidor la copia de su hoja y la respuesta, con copia oculta a `INQUIRY_NOTIFY_TO`; `CLAIM_PROVIDER` pone en ese correo la razón social, el RUC y el domicilio.

### Respaldos

El contenedor `backup` guarda cada `BACKUP_INTERVAL_HOURS` (24) las dos bases y las imágenes, y conserva los últimos `BACKUP_KEEP` (7). Con `BACKUP_S3_*` y `BACKUP_AGE_RECIPIENT`, además cifra cada respaldo y lo copia fuera del servidor. La configuración, el simulacro y los pasos para recuperar los datos están en [docs/OPERACION.md](docs/OPERACION.md#respaldos-y-recuperación).

```sh
docker compose exec backup sh /scripts/backup.sh             # respaldo ahora
docker compose exec postgres sh /scripts/verify-restore.sh   # ensayo: restaura el último en una base temporal y compara
```

## Desarrollo sin Docker

Node.js 26.15.1 y pnpm 11.29.1. Node 26 ya no incluye corepack, así que hay que instalar pnpm:

```sh
npm install --global pnpm@11.29.1
pnpm install --frozen-lockfile
pnpm dev:cms   # puerto 3001; necesita PostgreSQL y apps/cms/.env (ver apps/cms/.env.example)
pnpm dev:web   # puerto 3000; sirve el sitio de SITE_ID (apps/web/.env.example)
pnpm dev:api   # puerto 3002
```

| Comprobación                                        | Comando                                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Formato                                             | `pnpm format:check` (`pnpm format` lo corrige)                                                          |
| Estilo y tipos                                      | `pnpm lint` · `pnpm typecheck`                                                                          |
| Pruebas unitarias                                   | `pnpm test`                                                                                             |
| Contratos OpenAPI                                   | `pnpm openapi:validate`                                                                                 |
| Compilación                                         | `pnpm build`                                                                                            |
| Dependencias con avisos de seguridad                | `pnpm audit --prod`                                                                                     |
| Extremo a extremo (plataforma en marcha y sembrada) | `node --test apps/cms/test/platform.integration.mjs` con las variables `SEED_ADMIN_*` y `SEED_EDITOR_*` |

`pnpm test` mide además la cobertura y falla si baja del umbral de cada paquete (en su `package.json`: líneas, ramas y funciones). Cuenta el código que cargan las pruebas unitarias; los componentes de la web, las pantallas del panel y el acceso a la base se prueban con el recorrido de extremo a extremo y con la integración de la API, que no entran en esa cifra.

Al cambiar una colección del CMS: `pnpm --filter @platform/cms generate:types` y `pnpm --filter @platform/cms migrate:create <nombre>`. El esquema solo cambia con migraciones versionadas.
