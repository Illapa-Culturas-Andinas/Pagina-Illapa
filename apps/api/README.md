# @illapa/api

Instalación mínima de NestJS 12.5.0 con Fastify, sin Express y sin SDK de Google/Tripadvisor.

`GET /v1/health` es el único endpoint inicial. El backend no se conecta todavía al CMS ni a PostgreSQL.

## Ejecutar

```sh
pnpm --filter @illapa/api dev
curl http://127.0.0.1:3002/v1/health
```

Se usó compilación TypeScript con metadata de decoradores, necesaria para la inyección de dependencias Nest. No hay watch automático en este primer scaffold; reiniciar el comando tras los cambios.

## Reviews

`src/modules/reviews/review-provider.port.ts` define el contrato para Google y Tripadvisor. No hay proveedores activos hasta obtener:
- Credenciales aprobadas, cuenta facturable y cuotas de API.
- Condiciones de uso, atribución, licencias y política de almacenamiento de reseñas.
- Identificadores de ubicación validados y límites de tasa.
- Pruebas de timeouts, fallback, errores y registros sin datos personales.

TER-32: closed inquiry contract in `packages/contracts/inquiry-v1.openapi.json`.
Capture defaults off; no production delivery adapter. See
`docs/adr/ADR-005-inquiry-api.md` (PROPOSAL) and `docs/runbooks/inquiry-api.md`
for gates, variables, migrations, integration tests and operational limitations.
