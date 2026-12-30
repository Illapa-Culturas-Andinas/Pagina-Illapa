# @platform/cms

CMS de la plataforma: Payload 3 + Next.js 16 sobre PostgreSQL 17. Arquitectura en [docs/ARQUITECTURA.md](../../docs/ARQUITECTURA.md); uso del panel en [docs/MANUAL.md](../../docs/MANUAL.md).

```text
src/
  payload.config.ts     configuración: colecciones, idiomas del panel, endpoints
  shared/               lo global: roles, sitio activo, idiomas y errores, rutas, actividad, límite de peticiones,
                        token y acceso a la API de la plataforma
  catalog/              catálogo de componentes: un archivo por tipo (campos y proyección)
  collections/          una carpeta por colección: pages, templates, sites, categories, media, redirects, users…
  public/               lectura pública: endpoints y proyección de página y de sitio
  assistant/            asistente de contenidos (illapa-agent): su permiso de minutos y el esquema de las páginas
  admin/                interfaz propia del panel, por ámbito (sitio, páginas, plantillas, consultas, actividad)
  migrations/           esquema versionado (lo genera Payload)
seed/                   siembra: administrador y contenido de demostración (fuera del código de producción)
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

## Asistente de contenidos

El panel incluye un chat en una barra a la derecha (`src/admin/assistant`, botón **Asistente** de la cabecera) y propuestas en los campos de texto de cada página, con el agente de [illapa-agent](https://github.com/Illapa-Culturas-Andinas/Illapa-agent): corrige y mejora textos para SEO, completa campos vacíos y agrega filas (una pregunta frecuente, un día de itinerario) o componentes en páginas sin plantilla. Todo queda **como borrador**; publicar sigue siendo de una persona.

- El chat del panel habla con la API de la plataforma (`/v1/assistant/...`, ver `apps/api`), que deja constancia de cada uso y es la única que llama al agente. `ASSISTANT_URL` se configura allí; sin ella, el chat aparece desactivado.
- El agente **nunca recibe la sesión** de quien lo usa. Recibe un permiso (`src/assistant/delegation.ts`) que el CMS firma para esa sesión y que:
  - dura diez minutos;
  - solo abre estas rutas: `GET /api/users/me`, `GET /api/pages`, `GET /api/pages/:id`, `POST /api/pages?draft=true`, `PATCH /api/pages/:id?draft=true`, `GET /api/assistant/schema` y `GET /api/assistant/options`;
  - solo guarda borradores (un intento de publicar con él se rechaza, también si la cuenta es de un administrador);
  - deja de valer cuando esa persona cierra sesión;
  - actúa con los permisos de esa persona: solo ve y edita las páginas de sus sitios.
- `GET /api/assistant/schema` describe al agente los campos de las páginas y de cada componente (derivado de la configuración de Payload), para que vea los vacíos y sepa qué puede agregar.
