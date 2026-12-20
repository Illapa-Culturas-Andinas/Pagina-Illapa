# Operación

Cómo saber qué le pasa a la plataforma en marcha. Hoy cubre la API (`apps/api`); el CMS y las webs escriben sus registros por la salida estándar de sus contenedores, sin métricas ni trazas propias.

## Entrada desde Internet (TLS)

En el servidor, `compose.edge.yaml` pone delante un proxy inverso (Caddy) que termina TLS, redirige HTTP a HTTPS y reparte cada dominio a su servicio:

```
docker compose -f compose.yaml -f compose.edge.yaml up -d
```

Antes de arrancarlo:

1. Los cinco dominios (`DOMAIN_EN`, `DOMAIN_ES`, `DOMAIN_PT`, `DOMAIN_CMS`, `DOMAIN_API`) apuntan al servidor y los puertos 80 y 443 están abiertos.
2. `ACME_EMAIL` es el correo de la cuenta de certificados (Let's Encrypt avisa ahí si uno va a caducar).
3. Las direcciones públicas del `.env` (`WEB_URL_EN`, `WEB_URL_ES`, `WEB_URL_PT`, `CMS_PUBLIC_URL`, `API_PUBLIC_URL`) son las `https://` de esos dominios.

Los certificados se piden y se renuevan solos, y se guardan en el volumen `certificates`. El proxy es el único salto de confianza: la API y el CMS toman de él la dirección real del visitante para sus límites de peticiones. `/metrics` no se sirve hacia Internet.

Las webs y el panel envían su política de contenido (CSP) con un nonce por respuesta: un guion en línea que no lo lleve no se ejecuta. Con HTTPS, las tres piezas envían HSTS.

## Registros

La API escribe una línea JSON por suceso en la salida estándar (`docker compose logs api`). `LOG_LEVEL` fija el nivel (`info` por defecto).

| Campo                             | Qué es                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `time`, `level`, `service`, `msg` | Cuándo, gravedad, quién escribe y qué pasó (un texto fijo, para poder buscarlo).                      |
| `request`                         | Identificador de la petición. Vuelve en la cabecera `X-Request-Id`; si quien llama envía uno, se usa. |
| `trace`                           | Identificador de la traza, si hay colector de trazas.                                                 |
| `method`, `route`, `status`, `ms` | En las líneas `request`: método, patrón de la ruta, estado y duración.                                |
| `error`, `stack`                  | En los fallos: tipo de error y pila. Nunca el mensaje, que puede llevar datos de terceros.            |

Todas las líneas de una misma petición comparten `request`: con el `X-Request-Id` que recibió un cliente se encuentra todo lo que ocurrió al atenderlo.

No se registran cuerpos, credenciales, la consulta de la dirección ni datos de quien escribe. La comprobación de salud y la lectura de métricas no dejan línea.

| `msg`                                    | Significado                                                                       |
| ---------------------------------------- | --------------------------------------------------------------------------------- |
| `request`                                | Petición atendida; con `level: error` si terminó en 5xx.                          |
| `unhandled error`                        | Fallo que el código no esperaba; el cliente recibió un 503.                       |
| `repository failed`                      | Falló una operación con la base de datos.                                         |
| `job failed`                             | Falló una vuelta de un trabajo periódico (`job`); se reintenta sola.              |
| `reviews source rejected the request`    | Google o Tripadvisor rechazaron la consulta (`status`): suele ser la clave.       |
| `web did not confirm the content notice` | Una web no descartó su caché; verá el cambio cuando caduque.                      |
| `API startup failed`                     | La API no arrancó (`reason`): casi siempre, una variable de entorno mal definida. |

## Métricas

`GET /metrics` entrega las métricas en formato Prometheus a quien presenta `Authorization: Bearer <METRICS_TOKEN>`. Sin esa variable la ruta no existe.

| Métrica                        | Etiquetas                                                          | Qué mide                                   |
| ------------------------------ | ------------------------------------------------------------------ | ------------------------------------------ |
| `http_server_request_duration` | `http_request_method`, `http_route`, `http_response_status_code`   | Peticiones atendidas y su duración.        |
| `outbound_request_duration`    | `target`, `outcome` (`ok`, `timeout`, `network`, `status`, `open`) | Llamadas a otros servicios y su resultado. |
| `job_failures_total`           | `job`                                                              | Vueltas fallidas de los trabajos.          |
| `nodejs_eventloop_delay_p99`   | —                                                                  | Retraso del bucle de eventos, en segundos. |
| `process_memory_rss`           | —                                                                  | Memoria del proceso, en bytes.             |

`target` es `google-places`, `tripadvisor`, `assistant` o `web-revalidate`. `outcome: open` significa que el cortacircuitos de ese servicio está abierto.

Las métricas viven en la memoria de cada proceso: con varias réplicas de la API, cada una entrega las suyas.

## Trazas

Con `OTEL_EXPORTER_OTLP_ENDPOINT` la API envía trazas por OTLP (HTTP) a ese colector: un tramo por petición y uno por cada llamada saliente. Vale cualquier destino que hable OTLP; las credenciales van en `OTEL_EXPORTER_OTLP_HEADERS`. Sin la variable no se generan.

- Si quien llama envía `traceparent`, la API continúa su traza.
- La traza se propaga al asistente y a las webs, que son servicios propios; nunca a Google ni a Tripadvisor.
- `OTEL_TRACES_SAMPLER_ARG` (de 0 a 1) es la parte de las peticiones que se traza.
- Las consultas a la base de datos no tienen tramo propio.

## Alertas

`infrastructure/observability/alerts.yml` define las alertas en el formato de reglas de Prometheus. `docker compose --profile observability up -d` arranca un Prometheus que lee la API y las evalúa (`http://localhost:9090/alerts`). **A quién avisan está por decidir**: falta conectar un destino (correo, Slack, guardia).

| Alerta                    | Cuándo salta                                             | Qué mirar primero                                                       |
| ------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ApiCaida`                | La API no entrega métricas durante 2 minutos.            | Estado y registros del contenedor `api`.                                |
| `ApiErrores5xx`           | Más del 5 % de las peticiones fallan durante 10 minutos. | Líneas `"level":"error"`, agrupadas por `route`.                        |
| `ApiLenta`                | El percentil 95 pasa de 2 segundos durante 10 minutos.   | `outbound_request_duration` por servicio y el retraso del bucle.        |
| `ServicioExternoFalla`    | Más de la mitad de las llamadas a un servicio fallan.    | El `outcome` y el estado de ese servicio. Las reseñas se ocultan solas. |
| `TrabajoFalla`            | Un trabajo falla más de 3 veces en 15 minutos.           | Líneas `job failed`; lo habitual es el servidor de correo.              |
| `BucleDeEventosRetrasado` | El proceso va con más de 200 ms de retraso.              | CPU del contenedor y peticiones por minuto.                             |
