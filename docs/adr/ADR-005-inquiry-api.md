# ADR-005 — API de consultas TER-32

Estado: **PROPUESTA**, 2026-11-26. Responsable: Leonardo. Sin aprobación comercial/legal ni despliegue.

## Contexto

TER-28 necesita capturar consultas de visitantes con validación del servidor. El destino de Ventas no está validado. API posee lógica e integraciones; Payload posee contenido. Esta implementación no accede al CMS ni supone disponibilidad, precio, dominio o consentimiento.

## Propuesta implementada técnicamente

NestJS 12.5.0/Fastify 5.12.8, PostgreSQL 17 dedicado (`INQUIRY_DATABASE_URL`), esquema `inquiry` y migración 001 versionada. Se fija Fastify a la misma versión que ya resuelve el adaptador Nest. Contrato OpenAPI 3.1 en `packages/contracts/inquiry-v1.openapi.json`; Ajv 2020 valida ese mismo esquema sin coerción, eliminación de propiedades ni defaults. Tamaño máximo 16 KiB, email sintáctico, campos acotados y objeto cerrado. El email no prueba identidad.

Captura deshabilitada por defecto. Habilitar requiere base propia y secreto HMAC de al menos 32 caracteres; listas vacías de sitios u orígenes mantienen el endpoint deshabilitado. Cada solicitud exige Origin permitido y siteId permitido, sin tratar CORS como autenticación. No hay cookies ni lectura pública de consultas. Honeypot obligatorio vacío y rate limit por IP de conexión, por proceso, antes del parseo. No se confía en X-Forwarded-For salvo CIDR/IP de proxy configurado explícitamente. Las allowlists son independientes: cualquier origen aprobado puede capturar para cualquier siteId aprobado; un despliegue que necesite vinculación uno a uno debe usar configuraciones separadas o ampliar la política antes de activarse.

Clave de idempotencia por sitio, HMAC del contenido canónico y clave (sin IP persistida). Transacción atómica guarda consulta, outbox pendiente y evento. La restricción única resuelve concurrencia y el cambio de cuerpo con la misma clave produce 409. `202 pending_delivery` nunca acredita entrega. Reintentos idénticos devuelven el mismo recibo y estado de captura, incluso si el outbox fue entregado después. El recibo no concede acceso.

Puerto `InquiryDelivery`, sin implementación productiva ni envío real. El worker sin adaptador no modifica pendientes ni simula éxito. Paso explícito con bloqueo `FOR UPDATE SKIP LOCKED`, hasta cinco intentos, espera de 30/60/120/240 segundos tras fallos recuperables, timeout de cinco segundos y estado terminal failed. Eventos solo contienen UUID, estado, intento y tiempo. El timeout exige que el futuro adaptador respete AbortSignal y deduplique por UUID. La entrega es **al menos una vez**: un crash tras el envío y antes del commit puede repetir. No prometer exactamente una vez. Un crash durante una transacción revierte el intento; el límite cuenta intentos confirmados, no crashes.

No se implementa adaptador genérico HTTP/email: sin destinatario y semántica de confirmación aprobados, añadirlo aumentaría SSRF, secretos y entrega accidental. Solo hay adaptadores sintéticos en tests. No hay temporizador automático ni endpoint de administración; el siguiente adaptador requerirá revisión y mecanismo operativo autenticado.

Errores públicos cerrados sin detalles de framework/SQL. Logging Nest/Fastify desactivado para evitar PII y parámetros; la operación usa contadores SQL sin payload. Secretos únicamente por entorno, nunca en health. Consultas parametrizadas salvo DDL estático de migración. Retención inactiva sin valor explícito; purga manual elimina solo entregados por fecha de actualización y conserva pendientes/retry/failed para resolución humana. No hay plazo de eliminación legal asumido. Backups, réplicas y logs externos requieren su propia política.

## Alternativas

- Envío síncrono: menor código pero pierde consultas ante fallo externo o no permite acreditar captura; descartado.
- Tabla CMS: simplifica conexión pero viola ownership y aumenta acceso a datos editoriales; descartada.
- Rate limit persistente: apropiado para varias réplicas; se propone límite por instancia para esta entrega con memoria acotada, dejando la limitación explícita. Cada reinicio reinicia cuotas y N réplicas multiplican capacidad. No activar escala horizontal sin control compartido aprobado.

## Decisiones PENDIENTES y gates

Destino de Ventas por sitio, propietario y aceptación de entrega; proveedor/adaptador y operación del worker; consentimiento/base legal y texto de privacidad; datos mínimos definitivos; retención, eliminación de fallidos y backups; dominios CORS y sitios aprobados; proxy confiable; cuotas ante tráfico real; alertas, custodia de secretos y roles de base productivos. No hay valores comerciales inventados. Las credenciales runtime deben tener solo DML del esquema, separadas del propietario de migraciones.

TER-28: contrato y prueba HTTP disponibles, **E2E del formulario real pendiente con Royer**, ya que este checkout no tiene autorización para modificar apps/web. Royer debe probar validación, honeypot accesible, misma clave durante reintentos, 202 pendiente (sin afirmar envío), 409, 429 y 503 con datos sintéticos antes de aceptar la integración. No habilitar captura real hasta resolver gates comerciales y legales.

## Aclaraciones propuestas (27/11/2026, sin aprobar)

No cambian el comportamiento implementado; la captura sigue deshabilitada por defecto.

- **La configuración no acredita aprobación humana.** Un entorno completo con `INQUIRY_CAPTURE_ENABLED=true` y las listas de sitios y orígenes activa la captura; el servicio no comprueba que exista una decisión comercial o legal. Se propone registrar la aprobación fuera del servicio y verificarla antes de entregar esas variables a un entorno que reciba personas reales.
- **Matriz origen–sitio.** Antes de activar, revisar todas las combinaciones que permiten las dos listas independientes y aceptar cada una, o separar configuraciones. El servicio también admite orígenes `http:`; se propone aprobar solo `https:` fuera de pruebas locales.
- **`202` significa captura, no entrega.** El reintento idéntico repite el recibo original y no informa del estado del outbox. Ninguna interfaz debe presentar la consulta como enviada a Ventas o recibida por Ventas.
- El contrato 1.0.1 documenta además el preflight y `Retry-After`. Su patrón de `siteId` es más amplio que el de la lectura pública; unificarlo queda pendiente.

## Reversibilidad y evidencia

Desactivar captura conserva pendientes. Rollback destructivo solo en `illapa_ter32_test`, con nombre atestiguado y comentario `illapa:ter32:disposable`; nunca en una base real. Restaurar backup validado es la ruta operativa de recuperación real. CI añade job independiente PostgreSQL con HTTP sobre 3202, concurrencia, retry, purga y down/up. Ver runbook para ejecución local y limitaciones.

Fuentes consultadas: documentación instalada `fastify@5.12.8/docs/Reference/Server.md`, tipos del adaptador Nest 12.5.0; [Fastify server](https://fastify.dev/docs/v5.6.x/Reference/Server/) para contraste de opciones, [PostgreSQL 17 SELECT](https://www.postgresql.org/docs/17/sql-select.html) para SKIP LOCKED. La versión instalada prevalece sobre la referencia web anterior de Fastify.
