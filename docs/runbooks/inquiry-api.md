# TER-32 — operación de consultas (propuesta)

No desplegado. No existe destino de Ventas aprobado ni adaptador productivo. Ver ADR-005. No activar captura de personas reales mientras sigan pendientes consentimiento, destino y retención.

## Configuración

Variables exclusivas de API, sin usar DATABASE_URL del CMS:

| Variable | Comportamiento |
| --- | --- |
| INQUIRY_CAPTURE_ENABLED | Solo `true` activa captura; default false |
| INQUIRY_DATABASE_URL | PostgreSQL propio; obligatoria al activar |
| INQUIRY_HASH_SECRET | Secreto aleatorio privado >=32 caracteres; compartido entre réplicas, no rotar sin plan de idempotencia |
| INQUIRY_SITE_IDS | Lista de identificadores técnicos separados por coma; vacío deshabilita |
| INQUIRY_ORIGINS | Orígenes exactos separados por coma, sin slash final, path o wildcard; vacío deshabilita |
| INQUIRY_TRUSTED_PROXIES | IP/CIDR explícitos; vacío ignora XFF. El proxy debe limpiar cabeceras entrantes |
| INQUIRY_RATE_LIMIT | Entero positivo, default técnico 10 solicitudes por minuto e IP, por instancia; incluye preflight y errores |
| INQUIRY_RETENTION_DAYS | Ausente no purga; entero positivo elimina solo entregados después de este plazo desde entrega |
| HOST / PORT | Binding; pruebas 127.0.0.1:3202 |

La memoria de rate limit admite 10.000 IP HMAC activas; al saturarse rechaza nuevas hasta expirar ventanas. Reinicios borran cuotas. CORS y honeypot no frenan un cliente deliberado que falsifica Origin; combinar con límite perimetral antes de producción. No introducir un proxy confiable amplio sin revisar red. El hash de clave/cuerpo es dato pseudónimo; proteger igual que la base. No registrar cuerpo, email, IP, cabeceras, URLs con query ni excepciones en proxies/APM. Health `/v1/health` solo declara liveness y nombre de servicio, no readiness de base o entrega.

## Preparación y pruebas desechables

Windows: anteponer `C:\Users\User\.local\illapa-toolchain\node-v24.22.1-win-x64` a PATH y usar `pnpm.cmd` si ExecutionPolicy bloquea pnpm.ps1.

```powershell
pnpm.cmd install --frozen-lockfile
docker run --name illapa-ter32-pg -e POSTGRES_USER=illapa -e POSTGRES_PASSWORD=ter32_disposable -e POSTGRES_DB=illapa_ter32_test -p 127.0.0.1:55433:5432 -d postgres:17-alpine
$env:INQUIRY_DATABASE_URL='postgresql://illapa:ter32_disposable@127.0.0.1:55433/illapa_ter32_test'
$env:INQUIRY_DISPOSABLE_DATABASE='illapa_ter32_test'
pnpm.cmd --filter @illapa/api test:integration
docker rm -f illapa-ter32-pg
```

La contraseña del ejemplo solo pertenece al contenedor sintético. La suite exige nombre exacto y atestación; instala un comentario de base como segundo gate de rollback, hace truncado SOLO en esa base, prueba down/up con datos y deja el esquema migrado con fixtures sintéticos. No apuntarla a un clúster persistente. El comentario no prueba por sí mismo que una base sea desechable: el operador debe verificar contenedor y puerto antes de atestiguar. CI crea un servicio efímero independiente.

Migrar hacia adelante: `pnpm --filter @illapa/api migrate`, tras revisar target y backup. No se migra automáticamente al arrancar. Validar `schema_version=1`. Rollback CLI `pnpm --filter @illapa/api migrate:down` está limitado al fixture atestiguado y su comentario; no es una herramienta de rollback productivo. Las migraciones se serializan con advisory lock transaccional. Cambios posteriores deben añadir migraciones y no editar 001 aplicada.

## Contrato para TER-28

Fuente de verdad: `packages/contracts/inquiry-v1.openapi.json`, usada directamente por Ajv. `POST /v1/inquiries`, JSON `{siteId,name,email,message,website:""}`, Origin permitido e Idempotency-Key aleatoria de 16–128 caracteres alfanuméricos/guion/underscore. No agregar campos de tracking, URLs, consentimiento o precios sin nueva revisión del contrato. El honeypot no es texto para personas; Royer debe resolver accesibilidad sin enviarlo como valor real.

Conservar la misma clave/cuerpo durante un retry incierto. Una edición del cuerpo exige nueva clave. `202` devuelve UUID y pending_delivery; no significa enviado a Ventas. 400 inválido/bot; 403 origen/sitio; 409 conflicto de clave; 413 tamaño; 415 media; 429 con Retry-After 60; 503 deshabilitado o indisponible. No hay GET para consultar PII. No enviar credenciales del navegador. El contrato HTTP está probado; el E2E del formulario TER-28 sigue pendiente de Royer. La API no infiere idioma de siteId ni consulta el CMS para validarlo.

## Entrega, incidencias y retención

Sin adaptador, todos los outbox permanecen pending, intentos 0. No hay job automático de envío. El operador puede observar de forma privada y con rol autorizado:

```sql
SELECT state, count(*), min(updated_at) FROM inquiry.outbox GROUP BY state;
SELECT state, count(*) FROM inquiry.events GROUP BY state;
```

No seleccionar payload para observabilidad. `OutboxWorker.runOne()` es el puerto operativo para un futuro job autenticado, con un adaptador aprobado que deduplique por id, respete AbortSignal, use timeout propio y no registre el payload. Bloqueos se conservan durante la entrega (máximo cinco segundos si el adaptador coopera); pool 10 por proceso. Revisar esa capacidad antes de escala. Worker concurrente usa SKIP LOCKED; falla externa conserva retry/failed y evento sin error externo. Crash antes de commit puede duplicar entrega; no reenviar failed automáticamente. Resolver failed y aprobación de reintento bajo un procedimiento futuro, sin exponer administración pública.

503 implica no confirmar captura; repetir misma clave. Tras caída de base no se oculta éxito ni se envía por otro canal. No cambiar el secreto HMAC como solución improvisada. Para detener entrada, desactivar captura y reiniciar: consultas existentes permanecen en base propia. Diagnosticar conectividad fuera de logs públicos. Respaldar/restaurar con herramientas de PostgreSQL y probar en clon antes de operar datos reales; no hay runbook de producción aprobado.

`pnpm --filter @illapa/api run purge` es explícito, deshabilitado sin retención; elimina consulta, outbox y eventos entregados por cascade. No elimina failed/pending/retry ni backups; requiere política humana para éstos. Tras purga, la antigua clave puede crear otra consulta: acordar ventana de idempotencia y retención antes de activar. No hay default destructivo ni scheduler.


El artefacto actual requiere conservar la estructura del monorepo e incluir packages/contracts/inquiry-v1.openapi.json junto con apps/api/dist; el build TypeScript no copia este contrato fuera de packages. No hay empaquetado ni despliegue productivo aprobado.

## Evidencia local (2026-11-26)

Node 24.22.1 / pnpm 11.28.11, PostgreSQL 17 en illapa-ter32-pg:55433, HTTP 127.0.0.1:3202. Verificación final: pnpm lint, pnpm typecheck, pnpm build y pnpm test pasaron (67 tests: API 5, CMS 59, web 3). pnpm --filter @illapa/api test:integration pasó sobre HTTP real y PostgreSQL: validaciones negativas, CORS, rate/XFF, idempotencia concurrente y conflictos, captura atómica, worker concurrente, cinco intentos, timeout real, recuperación, purga y down/up atestiguado. migrate pasó; run purge informó disabled sin eliminar datos. Instalación frozen-lockfile pasó.

CI configurada, no ejecutada en GitHub. No hubo E2E con el formulario real TER-28, revisión independiente, adaptador comercial, envíos externos, despliegue, cambios DNS, push, PR, merge ni actualización Linear. El destino de Ventas y las decisiones legales permanecen pendientes; TER-32 no acredita todavía la aceptación funcional/comercial completa.
