# Documentación del proyecto — Illapa Culturas Andinas

> Monorepo pnpm (Node 24) en fase *bootstrap greenfield* para la plataforma digital de Illapa:
> sitios turísticos multi-mercado (inglés, español, portugués), independiente de TERANDES.
>
> **Stack:** Next.js + Payload CMS + NestJS + Fastify + PostgreSQL + Docker.

---

## 1. Aplicaciones (`apps/`)

### `apps/web` — Frontend público (Next.js)
Una sola base de código para todos los mercados.

| Ruta | Contenido |
|---|---|
| `src/sites/` | Configuración por mercado: `english/`, `spanish/`, `portuguese/`, más `registry.ts` y `types.ts`. |
| `src/templates/` | Plantillas compartidas: `home/`, `tour/`, `destination/`, `article/`, `category/`. |
| `src/components/` | Componentes del frontend. |
| `src/features/` | Funcionalidades por dominio. |
| `src/i18n/` | Internacionalización. |
| `src/adapters/` | Adaptadores de datos. |
| `src/app/`, `src/lib/` | App Router de Next.js y utilidades. |

### `apps/cms` — CMS editorial (Payload sobre PostgreSQL)
Fuente central de contenidos y gobierno editorial para todos los mercados.

| Ruta | Contenido |
|---|---|
| `src/collections/` | `Sites.ts`, `Media.ts`, `Users.ts`, `SiteMemberships.ts`, y carpetas `content/`, `editorial/`, `taxonomy/`, `sites/`. |
| `src/blocks/` | Bloques de contenido (vacío por ahora). |
| `src/workflows/` | Flujos editoriales. |
| `src/migrations/` | Migraciones de base de datos. |
| `src/access/` | Control de acceso. |
| `src/hooks/` | Hooks de Payload. |
| `src/admin/`, `src/editorial/`, `src/routing/`, `src/validators/`, `src/operations/`, `src/logging/` | Soporte administrativo, editorial, enrutado, validación, operaciones y logging. |
| `src/payload.config.ts` | Configuración principal de Payload. |

### `apps/api` — API (NestJS + Fastify)
Inicializada sin proveedores externos activos.

- `src/main.ts`, `src/app.module.ts`, `src/bootstrap/`, `src/common/`
- `src/modules/`: `health/` y `reviews/`

---

## 2. Paquetes compartidos (`packages/`)

Mayormente reservados o vacíos, se llenarán cuando haya necesidad real.

| Paquete | Propósito |
|---|---|
| `contracts/` | Contratos/tipos compartidos entre apps. |
| `ui/` | Componentes UI compartidos. |
| `templates/` | Reservado para un segundo consumidor de plantillas. |
| `config/` | Configuración compartida (placeholder). |
| `design-tokens/` | Tokens de diseño (placeholder). |
| `testing/` | Utilidades de test (placeholder). |

---

## 3. Infraestructura

### `infrastructure/`
- `deployment/markets/` — espacios para despliegues independientes por mercado: `english/`, `spanish/`, `portuguese/`.
- `docker/compose.dev.yaml` — PostgreSQL y servicios de desarrollo local.
- `database/`, `backup/`, `monitoring/` — operación de datos y observabilidad.

### `infra/local/cms/`
Entorno local del CMS: `Dockerfile.dev`, `compose.yaml`, `example.env` y README.

---

## 4. Herramientas (`tools/`) — vacías por ahora

| Herramienta | Propósito futuro |
|---|---|
| `content-import/` | Importación de contenidos. |
| `media-audit/` | Auditoría de medios. |
| `seo-audit/` | Auditoría SEO. |
| `wordpress-export/` | Exportación de WordPress. **Nota:** el README indica que NO se migrará contenido de WordPress; la web actual es solo referencia comercial/UX/SEO. |

---

## 5. Documentación (`docs/`)

| Carpeta | Contenido |
|---|---|
| `adr/` | Decisiones de arquitectura: ADR-001 monorepo, ADR-002 frontend multi-mercado, ADR-003 routing editorial. |
| `architecture/` | `BOUNDARIES.md` (límites) y `MULTI_MARKET.md` (estrategia multi-mercado). |
| `content-model/` | Modelos editoriales (`EDITORIAL_MODELS.md`), locales, validación TER10. |
| `seo/` | SEO internacional (`INTERNATIONAL.md`). |
| `security/` | Seguridad. |
| `runbooks/` | Guías operativas: `POSTGRESQL.md`, `ROUTE_EVIDENCE_MIGRATION.md`. |
| `project-management/` | Gestión de proyecto. |
| `archive/` | Material archivado. |

---

## 6. Estado del proyecto y acuerdos de negocio

- **Estado:** demostración local con rutas `/`, `/es/`, `/pt/`. Sin despliegues independientes, dominios aprobados ni publicación multisitio en Payload.
- El frontend está intencionalmente **noindex** y no tiene contenido turístico real.
- **Modelo de contenido:** blogs, tours, destinos y categorías comparten estructura; las portadas y excepciones pueden tener variaciones sutiles.
- **Primer mercado:** inglés. `andeancultures.com` e `illapaandeancultures.com` son candidatos sin aprobación ni verificación.
- Los modelos comerciales y el aislamiento editorial están pendientes.

### Responsables
- **Leonardo:** arquitectura, CMS, PostgreSQL, seguridad y contratos.
- **Royer:** frontend público, componentes, SEO técnico y despliegues frontend.
- **Linear** es la fuente operativa de tareas.

---

## 7. Desarrollo local

**Requisitos:** Node.js ≥ 24.22.1 (< 25), pnpm 11.28.11, Docker, PostgreSQL local.

```sh
corepack enable
corepack prepare pnpm@11.28.11 --activate
pnpm install --frozen-lockfile
cp apps/cms/.env.example apps/cms/.env
docker compose -f infrastructure/docker/compose.dev.yaml up -d
pnpm dev:web
# En terminales adicionales: pnpm dev:cms y pnpm dev:api
```

| Servicio | Puerto |
|---|---|
| Web | 3000 |
| CMS | 3001 |
| API | 3002 |

**Scripts raíz:** `dev:web`, `dev:cms`, `dev:api`, `build`, `typecheck`, `lint`, `test`.

**Lectura obligatoria:** `docs/adr/ADR-002-multi-market-frontend.md`, `docs/architecture/MULTI_MARKET.md`, `docs/seo/INTERNATIONAL.md`.
