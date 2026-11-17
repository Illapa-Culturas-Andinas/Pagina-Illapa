# @illapa/cms

Instalación base de **Payload 3.93.0** (línea estable, no beta) + Next.js 16.3.3 + PostgreSQL.

## Ejecutar localmente

1. Crear `.env` a partir de `.env.example` y generar un `PAYLOAD_SECRET` seguro.
2. Levantar PostgreSQL con el Compose de `infrastructure/docker`.
3. Ejecutar `pnpm --filter @illapa/cms dev`. Visitar `http://localhost:3001/admin`.
4. La primera creación de usuario es únicamente para el entorno local o staging.
5. Antes de producción: migraciones PostgreSQL revisadas, roles y permisos, doble aprobación editorial, medios aprobados y object storage.

## Estado intencional

- Solo existen `Users` y `Media`; la modelación editorial se hará en un PR independiente.
- Los medios tienen acceso restringido hasta disponer de una política real de publicación.
- No hay integraciones ni datos importados de WordPress.
- Para cambios de esquema en producción, utilizar migraciones versionadas: no sincronización automática.
- Después de instalar dependencias, regenerar import map y tipos mediante `pnpm --filter @illapa/cms generate:importmap` y `generate:types`.
