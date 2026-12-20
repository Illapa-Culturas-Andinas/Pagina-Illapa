# Operación

Cómo saber qué le pasa a la plataforma en marcha y cómo recuperarla. Hoy cubre la API (`apps/api`); el CMS y las webs escriben sus registros por la salida estándar de sus contenedores, sin métricas ni trazas propias.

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

## Límites de peticiones

| Qué se limita                      | Tope por defecto               | Variable                  | Dónde se cuenta            |
| ---------------------------------- | ------------------------------ | ------------------------- | -------------------------- |
| Formularios públicos               | 10 por minuto y visitante      | `INQUIRY_RATE_LIMIT`      | PostgreSQL, base de la API |
| Mensajes al asistente              | 60 por hora y persona          | `ASSISTANT_MESSAGE_LIMIT` | PostgreSQL, base de la API |
| Consultas de reseñas a cada fuente | 200 al día                     | `REVIEWS_DAILY_LIMIT`     | PostgreSQL, base de la API |
| Inicio de sesión del panel         | 20 cada 10 minutos y visitante | `LOGIN_RATE_LIMIT`        | PostgreSQL, base del CMS   |
| Pedir una contraseña nueva         | 5 por hora y visitante         | —                         | PostgreSQL, base del CMS   |
| Lectura pública del CMS            | 600 por minuto y origen        | `PUBLIC_RATE_LIMIT`       | Memoria de cada proceso    |
| Páginas de cada web                | 300 por minuto y visitante     | `WEB_RATE_LIMIT`          | Memoria de cada proceso    |
| Lectura de reseñas                 | 10 por minuto y visitante      | `INQUIRY_RATE_LIMIT`      | Memoria de cada proceso    |

Los que se cuentan en PostgreSQL valen lo mismo con una réplica que con varias y sobreviven a un reinicio. Delante de cada uno va una ventana en memoria: quien ya agotó su cupo no llega a la base. Si la base no responde, decide esa ventana y queda la línea `shared limit unavailable` en el registro.

Las webs leen del CMS por la red interna y se identifican con `CMS_READER_SECRET`: el límite público del CMS es para quien llega de fuera, no para ellas. **Sin ese secreto el CMS cuenta a las tres webs como un único visitante**, y un robot que pida muchas direcciones distintas las deja un minuto sin contenido. A los visitantes los limita cada web.

La clave de un visitante es una huella de su IP, nunca la IP. Las ventanas vencidas se borran cada minuto. Además, una cuenta del panel se bloquea 10 minutos tras 5 contraseñas erróneas.

## Base de datos y disco

Lo que impide que la base o el disco crezcan sin control:

- **Registros de los contenedores**: rotan, con 5 archivos de 10 MB por servicio como máximo.
- **Memoria**: cada servicio tiene un tope (`POSTGRES_MEMORY`, `CMS_MEMORY`, `API_MEMORY`, `WEB_MEMORY`); si lo supera, se reinicia él y no cae el servidor. Los valores por defecto suman unos 5 GB con Prometheus.
- **Consultas**: una consulta de la API se corta a los 10 segundos y una del CMS a los 30; una transacción abandonada, al minuto. Las de más de 2 segundos quedan en el registro de PostgreSQL.
- **Conexiones**: la API y el CMS abren como mucho 10 cada uno, de las 100 que admite PostgreSQL.
- **Consultas de clientes**: con `INQUIRY_RETENTION_DAYS`, la API borra cada hora las ya entregadas con más de esos días, y con ellas la constancia de uso del asistente. **Sin valor no se borra nada**: el plazo es una decisión de la empresa.
- **Libro de reclamaciones**: no se borra; la ley obliga a conservarlo.
- **Versiones de páginas**: 25 por página como máximo.
- **Caché de la web**: cada lectura del CMS se reutiliza 60 segundos (`CMS_CACHE_SECONDS`) y se descarta al publicar. Solo se guardan respuestas correctas.

## Respaldos y recuperación

El contenedor `backup` vuelca cada `BACKUP_INTERVAL_HOURS` (24) la base del CMS, la de la API y las imágenes subidas, y guarda los últimos `BACKUP_KEEP` (7) en el volumen `backups`. Ese volumen está en el mismo servidor: sirve para deshacer un error, no para perder el servidor. Para eso está la copia externa.

**Objetivos.** Se pierde como mucho lo hecho desde el último respaldo: 24 horas con el intervalo por defecto (baje `BACKUP_INTERVAL_HOURS` si es demasiado). El tiempo de recuperación de los datos lo mide el simulacro, que lo dice al terminar; a él hay que sumar el de preparar un servidor nuevo. Objetivo para la pérdida completa del servidor: 4 horas. No está medido en un servidor real.

### Copia externa cifrada

Cada respaldo se cifra en el servidor con una clave pública ([age](https://age-encryption.org)) y se sube ya cifrado a un almacén S3 (Backblaze B2 u otro). El servidor no tiene la clave privada: quien entre en él no puede leer los respaldos anteriores, y el proveedor del almacén tampoco.

1. Genere el par de claves **fuera del servidor** y guarde la privada en un gestor de contraseñas, con una segunda copia en otro sitio. Sin ella los respaldos externos no se pueden leer; nadie puede recuperarla.

   ```sh
   age-keygen -o clave-privada.txt   # la línea «public key: age1…» es la pública
   ```

2. En el almacén, cree un depósito privado y una clave de acceso limitada a él, **sin permiso de borrado**: así un intruso en el servidor no puede destruir los respaldos. Los antiguos los caduca una regla de ciclo de vida del depósito (por ejemplo, 90 días).
3. En el `.env` del servidor:

   | Variable                                                 | Valor                                                                     |
   | -------------------------------------------------------- | ------------------------------------------------------------------------- |
   | `BACKUP_S3_BUCKET`                                       | nombre del depósito; vacío, no se sube nada                               |
   | `BACKUP_S3_ENDPOINT`                                     | en Backblaze B2, `https://s3.<región>.backblazeb2.com`                    |
   | `BACKUP_S3_REGION`                                       | la región del depósito (en B2, por ejemplo `us-west-004`)                 |
   | `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | la clave de acceso                                                        |
   | `BACKUP_AGE_RECIPIENT`                                   | la clave pública (`age1…`)                                                |
   | `BACKUP_S3_PREFIX`                                       | carpeta dentro del depósito (`platform`)                                  |
   | `BACKUP_REMOTE_KEEP_DAYS`                                | solo si la clave puede borrar: días que se conservan. Mejor dejarlo vacío |

4. `docker compose up -d --build backup` y compruebe: `docker compose exec backup sh /scripts/backup.sh` debe terminar con «cifrado y copiado a …».

Con depósito y sin clave pública, el respaldo se niega: nada sale sin cifrar. En el almacén, cada respaldo es una carpeta con su marca de tiempo; el archivo `complete` se sube el último y un respaldo sin él se ignora.

### Vigilancia

`docker compose ps backup` muestra `unhealthy` si el último respaldo correcto (local y, si está configurada, la copia externa) tiene más del doble del intervalo. El motivo está en `docker compose logs backup`.

### Simulacro de restauración

Un respaldo que no se ha restaurado nunca no es un respaldo. Una vez al mes, y después de cambiar algo de esta sección:

```sh
docker compose run --rm -e AGE_IDENTITY="$(cat clave-privada.txt)" -e POSTGRES_PASSWORD backup sh /scripts/restore-drill.sh
```

Baja el último respaldo externo completo, lo descifra, restaura las dos bases en bases temporales, compara sus cuentas con las vivas, cuenta las imágenes, lo borra todo y dice cuánto tardó. No toca los datos reales. La clave privada se pasa solo para ese comando y no queda en el servidor. Las cuentas restauradas pueden ser menores que las vivas (el respaldo es anterior), nunca mayores.

Sin copia externa, `docker compose exec postgres sh /scripts/verify-restore.sh` hace el ensayo con el último respaldo local del CMS.

### Recuperar los datos en un servidor que funciona

Para volver al último respaldo externo tras un borrado o un daño en los datos. **Sustituye las dos bases y las imágenes actuales.**

```sh
docker compose stop cms api web-en web-es web-pt
docker compose run --rm --user 1000:1000 -v platform_media:/restore-media -e RESTORE_CONFIRM=yes \
  -e AGE_IDENTITY="$(cat clave-privada.txt)" -e POSTGRES_PASSWORD backup sh /scripts/restore.sh
docker compose up -d
```

Cada base se restaura en una sola transacción: o queda la del respaldo entera, o queda como estaba. El guion se niega si el CMS, la API o alguna web siguen en marcha, y se ejecuta con el usuario dueño de las imágenes (`1000`, el del CMS) para dejarlas con su mismo dueño. Para volver a un respaldo local en vez del externo, use `pg_restore` con las mismas opciones sobre el archivo de `/backups`.

### Recuperar tras perder el servidor

1. Servidor nuevo con Docker, el repositorio en la versión que estaba desplegada y el `.env` (guárdelo también fuera del servidor: contiene `PAYLOAD_SECRET`, sin el cual las sesiones y las claves guardadas dejan de valer).
2. `docker compose up -d --build`: crea las bases vacías y aplica las migraciones.
3. Restaure los datos con los tres comandos del apartado anterior.
4. Apunte los dominios al servidor nuevo y arranque la entrada con TLS (ver «Entrada desde Internet»).
5. Compruebe: entrar al panel, abrir una página con imágenes en cada web y enviar una consulta de prueba.

Los límites de peticiones y la caché no se respaldan: se reconstruyen solos.
