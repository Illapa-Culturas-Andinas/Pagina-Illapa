# @platform/api

API de la plataforma: NestJS 12 sobre Fastify, con su propia base de datos PostgreSQL. Hoy tiene una capacidad: las **consultas** que envía el formulario de la web.

```text
src/
  bootstrap/            arranque: servidor, cola de entrega y respuesta uniforme de errores
  modules/
    inquiry/            consultas: validación, almacenamiento, lectura para el panel y aviso por correo
    health/             comprobación de estado
migrations/             esquema de la base (SQL versionado)
scripts/                migrar y purgar consultas antiguas
tests/                  unitarias y de integración
```

El contrato está en `packages/contracts/inquiry-v1.openapi.json`: la API valida cada consulta contra él.

- `POST /v1/inquiries` — recibe una consulta. Solo desde los orígenes de las webs (`INQUIRY_ORIGINS`), con clave de idempotencia y límite de peticiones por origen. No guarda la IP: solo su huella.
- `GET /v1/inquiries` y `DELETE /v1/inquiries/:id` — las usa el panel del CMS, con el token que comparten (`INQUIRY_ADMIN_TOKEN`).
- `GET /v1/health`.

Con `INQUIRY_NOTIFY_TO` y los datos `SMTP_*`, cada consulta se envía además por correo; si el envío falla, la cola lo reintenta.

Libro de reclamaciones (`src/modules/claim`, contrato en `packages/contracts/claim-v1.openapi.json`):

- `POST /v1/claims` registra una hoja y devuelve su número correlativo.
- `GET /v1/claims` y `PUT /v1/claims/:id/response` son del panel (token `INQUIRY_ADMIN_TOKEN`): leer las hojas y registrar la respuesta, una sola vez. No hay borrado.

```sh
pnpm --filter @platform/api dev        # puerto 3002
pnpm --filter @platform/api migrate    # crea o actualiza el esquema
pnpm --filter @platform/api test
```

Las variables están descritas en `apps/api/.env.example`.
