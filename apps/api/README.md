# @platform/api

API de la plataforma: NestJS 12 sobre Fastify, con su propia base de datos PostgreSQL. Capacidades: las **consultas** que envía el formulario de la web, el **libro de reclamaciones**, los **avisos del CMS** (webhooks), el **asistente de contenidos** del panel y la **API para otros sistemas**, con su documentación en `/docs`.

```text
src/
  bootstrap/            arranque del servidor
  core/                 común a todos los módulos: configuración, base de datos, respuesta uniforme de
                        errores, correo saliente y políticas (token del panel, puerta de los formularios)
  modules/
    inquiry/            consultas
    claim/              libro de reclamaciones
    webhooks/           avisos del CMS: descartar la caché de las webs y avisar a los buscadores
    assistant/          asistente de contenidos del panel: única puerta al agente, con constancia de cada uso
    keys/               claves con las que entran otros sistemas
    content/            tours, páginas y categorías publicadas, para otros sistemas
    leads/              consultas para otros sistemas: leerlas y enviarlas
    docs/               documentación para desarrolladores
    health/             comprobación de estado
migrations/             esquema de la base (SQL versionado)
scripts/                migrar, purgar consultas antiguas y preparar el visor de la documentación
tests/                  unitarias y de integración
```

Cada módulo tiene un archivo por capa, con el mismo nombre en todos:

| Archivo           | Qué hace                                                                 |
| ----------------- | ------------------------------------------------------------------------ |
| `*.contract.ts`   | Tipos y validación contra el contrato OpenAPI de `@platform/contracts`   |
| `*.controller.ts` | Rutas HTTP: valida la petición, aplica las políticas y llama al servicio |
| `*.service.ts`    | Reglas de la capacidad y traducción de fallos a códigos estables         |
| `*.repository.ts` | Acceso a PostgreSQL; nada más ejecuta SQL                                |
| `*.mail.ts`       | Cliente de correo: qué mensaje se envía                                  |
| `*.client.ts`     | Cliente de un servicio externo (las webs, IndexNow), con tiempo límite   |
| `*.job.ts`        | Trabajo periódico (entregar y reintentar correos)                        |
| `*.module.ts`     | Módulo de Nest que une lo anterior                                       |

El contrato está en `packages/contracts/inquiry-v1.openapi.json`: la API valida cada consulta contra él.

- `POST /v1/inquiries` — recibe una consulta. Solo desde los orígenes de las webs (`INQUIRY_ORIGINS`), con clave de idempotencia y límite de peticiones por origen. No guarda la IP: solo su huella.
- `GET /v1/inquiries` y `DELETE /v1/inquiries/:id` — son del panel de administración (ver «Panel»).
- `GET /v1/health`.

Con `INQUIRY_NOTIFY_TO` y los datos `SMTP_*`, cada consulta se envía además por correo; si el envío falla, la cola lo reintenta.

Libro de reclamaciones (`src/modules/claim`, contrato en `packages/contracts/claim-v1.openapi.json`):

- `POST /v1/claims` registra una hoja y devuelve su número correlativo.
- `GET /v1/claims` y `PUT /v1/claims/:id/response` son del panel: leer las hojas y registrar la respuesta, una sola vez. No hay borrado.

**Avisos del CMS** (`src/modules/webhooks`, contrato en `packages/contracts/webhooks-v1.openapi.json`): `POST /v1/webhooks/content` — «el contenido público cambió». La API pide a cada web de `WEB_REVALIDATE_URLS` que descarte su caché (con `REVALIDATE_SECRET`, tres intentos) y, con `INDEXNOW_KEY`, avisa a los buscadores de las direcciones recién publicadas. Cada aviso llega firmado en `X-Platform-Signature`: un token de un minuto ligado al cuerpo exacto, firmado con `PLATFORM_TOKEN_SECRET`.

**Asistente de contenidos** (`src/modules/assistant`, contrato en `packages/contracts/assistant-v1.openapi.json`): el chat del panel llama a `/v1/assistant/conversations`, las sugerencias de los campos a `/v1/assistant/suggestions`, y la API reenvía cada petición al agente (`ASSISTANT_URL`, servicio illapa-agent). Pasa cualquier cuenta del panel, siempre en su propio nombre: su token (`GET /api/platform/token?scope=assistant`) lleva el permiso de minutos que el CMS emite para el agente, y la API se lo entrega tal cual; nunca ve ni reenvía una sesión. Cada petición se anota en `assistant.audit` **antes** de salir (quién, qué acción, sobre qué conversación y página) y se cierra con su resultado (estado, duración y si se guardó un borrador); el texto de los mensajes no se guarda. Sin `ASSISTANT_URL` o sin base de datos donde dejar constancia, el asistente responde `assistant_off`. `pnpm purge` borra las anotaciones con más de `INQUIRY_RETENTION_DAYS` días.

**OTM** (`src/modules/otm`, contrato en `packages/contracts/otm-v1.openapi.json`): `GET /v1/otm/itineraries?language=es|en|pt&search=…&after=…&limit=…` busca itinerarios en el OTM para cualquier cuenta del panel. Solo lectura: al OTM solo se envían una consulta fija y, si se usa una cuenta de servicio, la apertura de sesión. Sin `OTM_URL` y un acceso responde `503 otm_off`. Guía en `docs/integraciones/otm.md`.

**API para otros sistemas** (contrato en `packages/contracts/integrations-v1.openapi.json`; guía en `docs/integraciones/api.md`). Un CRM o una agencia entra con una clave propia, que un administrador crea en el panel; un programador del equipo crea las suyas:

- `src/modules/keys`: crear, listar y anular claves (`/v1/keys`, del panel) y la puerta que comprueba la clave, su permiso, su mercado y su límite (`keys.guard.ts`). `CRM_API_KEY`, anterior a estas claves, sigue leyendo leads. `GET /v1/keys/uses` dice qué se hizo con ellas y qué se sale de lo normal; los umbrales están en `uses.repository.ts`.
- `src/modules/content`: `GET /v1/sites`, `/v1/categories`, `/v1/tours` y `/v1/pages`. Lee del CMS (`CMS_BASE_URL`) por su contrato público y reutiliza cada respuesta un minuto.
- `src/modules/leads`: `GET /v1/leads` entrega las consultas, de la más antigua a la más reciente; `POST /v1/leads` recibe las de otra empresa y las guarda con su nombre.
- `src/modules/docs`: la documentación en `/docs`, generada del contrato. El visor se copia y comprime al compilar (`apps/api/scripts/docs-assets.mjs`).

**Resultados de SEO** (`src/modules/seo`, contrato en `packages/contracts/seo-v1.openapi.json`): `GET /v1/seo/overview?days=7|28|90` reúne Search Console, Analytics y Clarity, y `GET /v1/seo/speed?url=…&device=…&language=…` mide una página con PageSpeed. Solo para el panel: el sitio y sus propiedades vienen en el token que firma el CMS. Cada fuente sin su variable (`GOOGLE_SERVICE_ACCOUNT`, `PAGESPEED_API_KEY`, `CLARITY_API_TOKENS`) está apagada; ver `docs/integraciones/seo.md`.

**Reseñas de terceros** (`src/modules/reviews`, contrato en `packages/contracts/reviews-v1.openapi.json`): `GET /v1/reviews?source=google|tripadvisor&place=…&language=…&count=…` pide a la fuente las reseñas de un lugar y las entrega con una forma común. No guarda nada (las condiciones de las fuentes lo prohíben; ver `docs/integraciones`), solo atiende a los orígenes de las webs (`INQUIRY_ORIGINS`) y a los lugares de `REVIEWS_GOOGLE_PLACE_IDS` y `REVIEWS_TRIPADVISOR_LOCATION_IDS`, con el límite por visitante de `INQUIRY_RATE_LIMIT` y un tope de `REVIEWS_DAILY_LIMIT` consultas a cada fuente en 24 horas. Una fuente sin clave (`GOOGLE_PLACES_API_KEY`, `TRIPADVISOR_API_KEY`) responde `503 reviews_off`. Las llamadas salen por `src/core/upstream.ts`: tiempo límite, tres intentos con espera creciente ante fallos de red o errores 5xx y un cortacircuitos que, tras cinco fallos seguidos o un 429, deja de llamar a esa fuente durante un minuto (o lo que pida `Retry-After`). `GET /robots.txt` cierra toda la API a los rastreadores.

**Observabilidad** (`src/core/log.ts`, `telemetry.ts` y `telemetry.gate.ts`; guía en `docs/OPERACION.md`): cada petición recibe un identificador (`X-Request-Id`) que acompaña a todas sus líneas del registro, escrito en JSON por la salida estándar (`LOG_LEVEL`). `GET /metrics` entrega métricas en formato Prometheus a quien presenta `METRICS_TOKEN`, y con `OTEL_EXPORTER_OTLP_ENDPOINT` se envían trazas por OTLP. Un fallo inesperado, una vuelta fallida de un trabajo o un arranque fallido ya no se pierden: quedan escritos.

**Límites** (`src/core/limits.ts`): los formularios, los mensajes al asistente y el tope diario de reseñas se cuentan en la tabla `limits.windows` (migración 004), compartida por todas las réplicas; la lógica está en `@platform/kernel/rate-limit`. Tabla completa en `docs/OPERACION.md`.

**Panel.** Las rutas del panel piden `Authorization: Bearer <token>`: un token de cinco minutos que el CMS firma para quien tiene la sesión abierta (`GET /api/platform/token`), con su identificador y su rol. La API comprueba la firma con `PLATFORM_TOKEN_SECRET`, el destinatario y la caducidad, y solo deja pasar a administradores. El navegador del panel llama a la API directamente, así que la API responde a su consulta previa (CORS) solo para los orígenes de `PANEL_ORIGINS` (la dirección pública del CMS).

```sh
pnpm --filter @platform/api dev        # puerto 3002
pnpm --filter @platform/api migrate    # crea o actualiza el esquema
pnpm --filter @platform/api test
pnpm --filter @platform/api test:integration   # contra un PostgreSQL desechable (ver el paso del CI)
```

Las variables están descritas en `apps/api/.env.example`.
