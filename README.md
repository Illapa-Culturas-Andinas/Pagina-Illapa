# Illapa Culturas Andinas — Nueva plataforma digital

> **Estado:** inicialización técnica en rama de trabajo. No está conectada a producción ni preparada para servir contenido comercial.

Monorepositorio independiente de Illapa. No tiene dependencias del repositorio de TERANDES.

## Arquitectura

- `apps/web`: frontend público Next.js, localizado en inglés (raíz), español (`/es/`) y portugués (`/pt/`).
- `apps/cms`: Payload CMS sobre Next.js y PostgreSQL, desplegado de forma independiente.
- `apps/api`: NestJS + Fastify, preparado para futuras integraciones con Google y Tripadvisor; **sin credenciales ni integraciones activadas**.
- `packages/`: contratos, UI y configuración de Illapa, incorporados cuando sean necesarios.
- `infrastructure/`, `tools/`, `docs/`: operación, herramientas, ADR y runbooks.

El contenido editorial diferenciado por mercado se mantendrá en Payload, **no** en archivos de frontend. Las carpetas `i18n/locales` solo contienen textos propios de interfaz.

## Requisitos

- Node.js 24.22.3 o superior de la línea 24 (según compatibilidad de Payload).
- pnpm 11.28.11 a través de Corepack.
- Docker con PostgreSQL para ejecutar Payload localmente.

## Desarrollo (una vez descargadas las dependencias)

```sh
corepack enable
corepack prepare pnpm@11.28.11 --activate
pnpm install
cp apps/cms/.env.example apps/cms/.env
docker compose -f infrastructure/docker/compose.dev.yaml up -d
pnpm dev:web
# En terminales separadas:
pnpm dev:cms
pnpm dev:api
```

Puertos iniciales: web `3000`, CMS `3001`, API `3002`. Secrets reales nunca se suben a Git.

**Aviso:** el primer CI genera un `pnpm-lock.yaml` como artefacto cuando aún no está versionado. Antes de merge a `main`, ejecutar `pnpm install` con red, versionar el lockfile y pasar CI con instalación congelada. Este scaffold no equivale a una instalación ejecutada en producción.

## Seguridad y flujo

El portal CMS actualmente es una instalación base. Los roles, aprobación de una versión exacta y medios públicos aprobados son hitos bloqueantes antes de abrir la web a editores. No hay publicación automática al dominio `illapa.com`.

Ver `docs/adr/ADR-001-monorepo.md` y `docs/architecture/BOUNDARIES.md`.
