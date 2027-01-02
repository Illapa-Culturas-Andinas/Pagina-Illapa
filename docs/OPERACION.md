# Operación

Cómo saber qué le pasa a la plataforma en marcha, cómo recuperarla y cómo se publica y despliega una versión. Hoy cubre la API (`apps/api`); el CMS y las webs escriben sus registros por la salida estándar de sus contenedores, sin métricas ni trazas propias.

## Entrada desde Internet (TLS)

En el servidor, `compose.edge.yaml` pone delante un proxy inverso (Caddy) que termina TLS, redirige HTTP a HTTPS y reparte cada dominio a su servicio:

```
docker compose -f compose.yaml -f compose.edge.yaml up -d
```

Antes de arrancarlo:

1. Los cinco dominios (`DOMAIN_EN`, `DOMAIN_ES`, `DOMAIN_PT`, `DOMAIN_CMS`, `DOMAIN_API`) apuntan al servidor y los puertos 80 y 443 están abiertos.
2. `ACME_EMAIL` es el correo de la cuenta de certificados (Let's Encrypt avisa ahí si uno va a caducar).
3. Las direcciones públicas del `.env` (`WEB_URL_EN`, `WEB_URL_ES`, `WEB_URL_PT`, `CMS_PUBLIC_URL`, `API_PUBLIC_URL`) son las `https://` de esos dominios.

Con el servicio de imágenes activado hay un dominio más, `DOMAIN_IMAGES` (ver [Servicio de imágenes](#servicio-de-imágenes)).

Los certificados se piden y se renuevan solos, y se guardan en el volumen `certificates`. El proxy es el único salto de confianza: la API y el CMS toman de él la dirección real del visitante para sus límites de peticiones. `/metrics` no se sirve hacia Internet.

Las webs y el panel envían su política de contenido (CSP) con un nonce por respuesta: un guion en línea que no lo lleve no se ejecuta. Con HTTPS, las tres piezas envían HSTS.

### Mercados en carpetas de un mismo dominio

Por defecto cada mercado ocupa un dominio. Para publicarlos en uno solo, con un mercado en la raíz y los otros en `/es/` y `/pt/`:

1. En el `.env`, `WEB_URL_ES` y `WEB_URL_PT` llevan la carpeta (`https://www.ejemplo.com/es`), y `DOMAIN_ES` y `DOMAIN_PT` repiten `DOMAIN_EN`.
2. `WEB_BASE_PATH_ES=/es` y `WEB_BASE_PATH_PT=/pt`, con una imagen para cada una (`WEB_ES_IMAGE`, `WEB_PT_IMAGE`): Next fija la carpeta al construir. `docker compose build` las crea.
3. `WEB_REVALIDATE_URLS=http://web-en:3000,http://web-es:3000/es,http://web-pt:3000/pt`.
4. `PROXY_CONFIG=Caddyfile.carpetas` reparte las carpetas a sus webs.
5. En el panel, la «Dirección pública» de cada sitio lleva su carpeta. Las rutas de las páginas se escriben sin ella.

Los buscadores solo leen el `robots.txt` de la raíz: lo sirve el mercado que la ocupa y anuncia los mapas de los otros. La publicación automática de versiones construye solo la web de la raíz; antes de usar carpetas en un servidor que se despliega así, hay que añadir a `infrastructure/release` las imágenes de las carpetas.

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

| Qué se limita                      | Tope por defecto               | Variable                      | Dónde se cuenta            |
| ---------------------------------- | ------------------------------ | ----------------------------- | -------------------------- |
| Formularios públicos               | 10 por minuto y visitante      | `INQUIRY_RATE_LIMIT`          | PostgreSQL, base de la API |
| Mensajes al asistente              | 60 por hora y persona          | `ASSISTANT_MESSAGE_LIMIT`     | PostgreSQL, base de la API |
| Sugerencias del asistente          | 300 por hora y persona         | `ASSISTANT_SUGGESTION_LIMIT`  | PostgreSQL, base de la API |
| API para otros sistemas            | 120 por minuto y clave         | El de cada clave, en el panel | PostgreSQL, base de la API |
| Claves de API equivocadas          | 30 por minuto y visitante      | —                             | PostgreSQL, base de la API |
| Consultas de reseñas a cada fuente | 200 al día                     | `REVIEWS_DAILY_LIMIT`         | PostgreSQL, base de la API |
| Inicio de sesión del panel         | 20 cada 10 minutos y visitante | `LOGIN_RATE_LIMIT`            | PostgreSQL, base del CMS   |
| Pedir una contraseña nueva         | 5 por hora y visitante         | —                             | PostgreSQL, base del CMS   |
| Códigos de acceso por correo       | 5 cada 15 minutos y cuenta     | —                             | PostgreSQL, base del CMS   |
| Reenvío de invitaciones            | 5 por hora y cuenta invitada   | —                             | PostgreSQL, base del CMS   |
| Lectura pública del CMS            | 600 por minuto y origen        | `PUBLIC_RATE_LIMIT`           | Memoria de cada proceso    |
| Páginas de cada web                | 300 por minuto y visitante     | `WEB_RATE_LIMIT`              | Memoria de cada proceso    |
| Lectura de reseñas                 | 10 por minuto y visitante      | `INQUIRY_RATE_LIMIT`          | Memoria de cada proceso    |

Los que se cuentan en PostgreSQL valen lo mismo con una réplica que con varias y sobreviven a un reinicio. Delante de cada uno va una ventana en memoria: quien ya agotó su cupo no llega a la base. Si la base no responde, decide esa ventana y queda la línea `shared limit unavailable` en el registro.

Las webs leen del CMS por la red interna y se identifican con `CMS_READER_SECRET`: el límite público del CMS es para quien llega de fuera, no para ellas. **Sin ese secreto el CMS cuenta a las tres webs como un único visitante**, y un robot que pida muchas direcciones distintas las deja un minuto sin contenido. A los visitantes los limita cada web.

La clave de un visitante es una huella de su IP, nunca la IP. Las ventanas vencidas se borran cada minuto. Además, una cuenta del panel se bloquea 10 minutos tras 5 contraseñas erróneas.

## Base de datos y disco

Lo que impide que la base o el disco crezcan sin control:

- **Registros de los contenedores**: rotan, con 5 archivos de 10 MB por servicio como máximo.
- **Imágenes**: cada despliegue borra las de versiones anteriores a la previa (ver «Qué hace el despliegue»).
- **Memoria**: cada servicio tiene un tope (`POSTGRES_MEMORY`, `CMS_MEMORY`, `API_MEMORY`, `WEB_MEMORY`); si lo supera, se reinicia él y no cae el servidor. Los valores por defecto suman unos 5 GB con Prometheus.
- **Consultas**: una consulta de la API se corta a los 10 segundos y una del CMS a los 30; una transacción abandonada, al minuto. Las de más de 2 segundos quedan en el registro de PostgreSQL.
- **Conexiones**: la API y el CMS abren como mucho 10 cada uno, de las 100 que admite PostgreSQL.
- **Consultas de clientes**: con `INQUIRY_RETENTION_DAYS`, la API borra cada hora las ya entregadas con más de esos días, y con ellas la constancia de uso del asistente. **Sin valor no se borra nada**; el plazo decidido es de 365 días (ver [RETENCION.md](RETENCION.md)).
- **Libro de reclamaciones**: no se borra; la ley obliga a conservarlo.
- **Versiones de páginas**: 25 por página como máximo.
- **Caché de la web**: cada lectura del CMS se reutiliza 60 segundos (`CMS_CACHE_SECONDS`) y se descarta al publicar. Solo se guardan respuestas correctas.

## Respaldos y recuperación

El contenedor `backup` vuelca cada `BACKUP_INTERVAL_HOURS` (24) la base del CMS, la de la API y las imágenes subidas, y guarda los últimos `BACKUP_KEEP` (7) en el volumen `backups`. Del servicio de imágenes guarda solo las dos últimas copias: sus archivos nunca cambian, así que la última sirve también para una base anterior, salvo las imágenes borradas desde entonces. Ese volumen está en el mismo servidor: sirve para deshacer un error, no para perder el servidor. Para eso está la copia externa.

**Objetivos.** Se pierde como mucho lo hecho desde el último respaldo: 24 horas con el intervalo por defecto (baje `BACKUP_INTERVAL_HOURS` si es demasiado). El tiempo de recuperación de los datos lo mide el simulacro, que lo dice al terminar; a él hay que sumar el de preparar un servidor nuevo. Objetivo para la pérdida completa del servidor: 4 horas. No está medido en un servidor real.

### Copia externa cifrada

Cada respaldo se cifra en el servidor con una clave pública ([age](https://age-encryption.org)) y se sube ya cifrado a un almacén S3 (Backblaze B2 u otro). El servidor no tiene la clave privada: quien entre en él no puede leer los respaldos anteriores, y el proveedor del almacén tampoco.

1. Genere el par de claves **fuera del servidor** y guarde la privada en un gestor de contraseñas, con una segunda copia en otro sitio. Sin ella los respaldos externos no se pueden leer; nadie puede recuperarla.

   ```sh
   age-keygen -o clave-privada.txt   # la línea «public key: age1…» es la pública
   ```

2. En el almacén, cree un depósito privado y una clave de acceso limitada a él, **sin permiso de borrado**: así un intruso en el servidor no puede destruir los respaldos. Los antiguos los caduca una regla de ciclo de vida del depósito: 90 días (ver [RETENCION.md](RETENCION.md)).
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
docker compose stop cms api images web-en web-es web-pt
docker compose run --rm --user 1000:1000 -v platform_media:/restore-media -v platform_images:/restore-images \
  -e RESTORE_CONFIRM=yes \
  -e AGE_IDENTITY="$(cat clave-privada.txt)" -e POSTGRES_PASSWORD backup sh /scripts/restore.sh
docker compose up -d
```

Cada base se restaura en una sola transacción: o queda la del respaldo entera, o queda como estaba. El guion se niega si el CMS, la API, el servicio de imágenes o alguna web siguen en marcha, y se ejecuta con el usuario dueño de las imágenes (`1000`, el del CMS) para dejarlas con su mismo dueño. Para volver a un respaldo local en vez del externo, use `pg_restore` con las mismas opciones sobre el archivo de `/backups`.

### Recuperar tras perder el servidor

1. Servidor nuevo con Docker, el repositorio en la versión que estaba desplegada y el `.env` (guárdelo también fuera del servidor: contiene `PAYLOAD_SECRET`, sin el cual las sesiones y las claves guardadas dejan de valer).
2. `docker compose up -d --build`: crea las bases vacías y aplica las migraciones.
3. Restaure los datos con los tres comandos del apartado anterior.
4. Apunte los dominios al servidor nuevo y arranque la entrada con TLS (ver «Entrada desde Internet»).
5. Compruebe: entrar al panel, abrir una página con imágenes en cada web y enviar una consulta de prueba.

Los límites de peticiones y la caché no se respaldan: se reconstruyen solos.

## Servicio de imágenes

El contenedor `images` arranca siempre, pero el CMS no lo usa hasta que tiene dirección pública. Para activarlo:

1. Cree el dominio (por ejemplo `img.ejemplo.com`) y apúntelo al servidor.
2. Con `compose.edge.yaml`, ponga `DOMAIN_IMAGES=img.ejemplo.com` en el `.env`. Con otro proxy delante, reenvíe ese dominio al puerto local `IMAGES_PORT` (3005), con HTTPS y solo para `GET` y `HEAD`. Si no puede tocar ese proxy, use Cloudflare (más abajo) y salte el paso 3.
3. Compruebe que `https://img.ejemplo.com/health` responde `{"status":"ok"}`.
4. Defina `IMAGES_PUBLIC_URL=https://img.ejemplo.com` y recree los servicios. En una instancia con archivo `infrastructure/release/webs.<carpeta>.env`, va en él y se aplica con el despliegue. Las webs de un alojamiento aparte la reciben solas del CMS.

Desde entonces, cada imagen que se sube va al servicio. Las que ya había siguen en el CMS, o en su dirección de origen; para llevarlas también:

```sh
docker compose run --rm -e IMAGES_DRY_RUN=true cms pnpm images:adopt   # solo cuenta las que faltan
docker compose run --rm cms pnpm images:adopt
```

En la instancia `illapa` lo hace, sin entrar al servidor, el flujo «Imágenes al servicio» (`.github/workflows/images.yml`), que se lanza a mano.

Con las webs en un alojamiento aparte, espere antes a que su cron haya pasado (cinco minutos): hasta entonces no admiten el dominio nuevo. Se puede repetir, y no borra los archivos del CMS. También rehace las que llegaron al servicio antes de que hubiera recortes. Tarda unos cuatro segundos por foto y ocupa algo más de medio MB por cada una. Para que redimensione iLoveIMG, añada su clave antes ([iLoveIMG](integraciones/iloveimg.md)).

No quite `IMAGES_PUBLIC_URL` una vez en uso: las imágenes subidas al servicio dejarían de verse. El servicio solo guarda las versiones WebP, que son las que entran en los respaldos (`images-<marca>.tar`); del JPG o PNG que se subió no queda copia.

### Ordenar el contenido

Cuando el equipo aprueba una lista de cambios de nombre o de sección, se escribe en `apps/cms/scripts/organize/<idioma>.json` y la aplica el flujo «Ordenar contenido» (`.github/workflows/organize.yml`), que se lanza a mano: primero con «Solo el informe» y, si dice lo esperado, sin él. Hace un respaldo antes de escribir. Cambia nombres de categorías, mueve páginas (su dirección antigua redirige a la nueva), retira las repetidas a la papelera, pasa a ficha de tour las que estaban como artículo y actualiza los enlaces del sitio. Salta y avisa de las páginas con cambios sin publicar. Se puede repetir.

### Dominio de las imágenes con Cloudflare

Es la entrada de `img.illapa.com`. El dominio pasa por Cloudflare (registro A con proxy) y lo atiende un Worker, `infrastructure/cloudflare/imagenes.js`, con la ruta `img.illapa.com/*`. El Worker pide cada imagen a `https://cms.illapa.com/imagenes/…`, que la toma del servicio por la red interna, y Cloudflare guarda una copia cerca del visitante. Así no hacen falta otro certificado ni otro puerto abierto en el servidor.

- El plan gratuito admite 100.000 peticiones al día entre todas las imágenes; pasado el tope, las imágenes nuevas para cada visitante dejan de verse hasta el día siguiente. El navegador guarda cada una un año, así que las visitas repetidas no cuentan.
- Un cambio en ese archivo no se publica con el despliegue: hay que subirlo a Cloudflare. Si cambia la forma de las direcciones, antes de desplegar.

## Versiones y despliegue

**Cada cambio que entra en `main` llega solo a producción.** Cuando el CI de ese cambio termina bien, el flujo `Publicación` (`.github/workflows/release.yml`) publica sus imágenes y las despliega en el servidor. Lo que se despliega son siempre imágenes publicadas y firmadas; nunca se construye en el servidor.

### Qué versión lleva cada despliegue

- Un cambio en `main` se publica como `<versión en curso>-main.<número>.<commit>` (por ejemplo `0.1.0-main.57.1a2b3c4`): la versión del `package.json` de la raíz, el número de la publicación y el commit.
- Una versión numerada es una etiqueta `vX.Y.Z` ([SemVer](https://semver.org/lang/es/)): `X` si rompe algo que usaba quien opera o integra, `Y` si añade, `Z` si corrige. Para publicarla: en un PR, ponga la versión en el `package.json` de la raíz y convierta «Sin publicar» de `CHANGELOG.md` en `## [X.Y.Z] - AAAA-MM-DD`; con el PR fusionado, `git tag vX.Y.Z && git push origin vX.Y.Z`. El flujo comprueba que la etiqueta, `package.json` y el registro de cambios dicen lo mismo.

### Qué hace la publicación

`infrastructure/release/publish.sh`:

- construye las seis imágenes (`cms`, `web`, `api`, `images`, `backup` y `assistant`, esta desde [Illapa-agent](integraciones/asistente.md)) con su inventario de componentes (SBOM) y su procedencia, y las sube a `ghcr.io/<organización>/<repositorio>/<imagen>:<versión>`;
- escanea lo subido con las mismas reglas que el CI;
- firma por digest las que pasan. Una imagen sin firma no pasó el escaneo o no salió de este flujo, y el despliegue la rechaza.

El inventario de una imagen se lee con `docker buildx imagetools inspect <imagen>@<digest> --format '{{ json .SBOM }}'`.

**Clave de firma.** La privada y su contraseña están en los secretos `COSIGN_PRIVATE_KEY` y `COSIGN_PASSWORD` del repositorio; la pública (`cosign.pub`), en `infrastructure/release/`. Para cambiarla: `cosign generate-key-pair`, sustituir los dos secretos y el archivo. La firma no se anota en el registro público de transparencia de Sigstore: el repositorio es privado y ese registro publicaría su nombre.

### Qué hace el despliegue

`infrastructure/release/ship.sh` entra por SSH con el usuario de despliegue. El servidor no tiene el repositorio ni credenciales propias: recibe `compose.yaml`, `compose.edge.yaml`, `.env.example` y la carpeta `infrastructure/` de esa versión, y un permiso para bajar las imágenes que caduca con la ejecución y se retira al terminar. Después ejecuta allí `infrastructure/release/deploy.sh`, que:

1. Baja las seis imágenes y comprueba su firma con `cosign.pub`. Si una falla, no cambia nada.
2. Hace un respaldo (y su copia externa, si está configurada).
3. Fija las imágenes por digest en el `.env` (`CMS_IMAGE`, `WEB_IMAGE`, `API_IMAGE`, `IMAGES_IMAGE`, `BACKUP_IMAGE`, `RELEASE_VERSION`), incorpora el correo saliente si está el secreto `PRODUCTION_SMTP_PASSWORD` (ver [correo.md](integraciones/correo.md)) y guarda el anterior en `.env.previous`.
4. Recrea los servicios y espera a que estén sanos. Las migraciones se aplican antes de arrancar.
5. Si no arrancan sanos, vuelve a las imágenes anteriores y el flujo termina con error.
6. Si arrancan sanos, borra las imágenes de versiones más antiguas: conserva la desplegada y la anterior, y nunca
   las que use un contenedor. Cada versión ocupa unos 2,8 GB.

Un cambio en `infrastructure/proxy/Caddyfile` necesita además `docker compose restart proxy` en el servidor.

### Administrador principal

Ponga su correo en `PRINCIPAL_ADMIN_EMAIL` (en el `.env` del servidor, o con el secreto `PRODUCTION_PRINCIPAL_ADMIN_EMAIL` de GitHub y un despliegue) y reinicie el CMS. Si la cuenta no existe, se crea y le llega un enlace para elegir contraseña, válido 72 horas; pasado ese tiempo, «¿Olvidó su contraseña?» envía otro. El principal anterior queda como administrador normal: el nuevo puede eliminarlo desde Usuarios. Para nombrar a otra persona, cambie la variable.

Cada valor de la variable se aplica una sola vez: si el principal cambia después su correo en el panel, conserva el puesto aunque la variable siga con el anterior. Si perdió el acceso a su buzón y a su cuenta, corrija la variable y reinicie; para volver a aplicar el mismo valor, ejecute antes `UPDATE users SET principal_source = NULL WHERE principal;`.

Si el principal pierde su aplicación de autenticación, quítesela en la base:

```sql
UPDATE users SET totp_enabled = false, totp_secret = NULL WHERE principal;
```

### Volver atrás

En GitHub: Actions → Publicación → «Run workflow», con una versión ya publicada (la que estaba antes aparece en `RELEASE_VERSION` de `.env.previous` y en el historial del flujo). Cambia las imágenes, no la base: una migración ya aplicada se queda. Si la versión nueva migró la base de forma incompatible con la anterior, la vuelta atrás completa es restaurar el respaldo del paso 2 (ver «Recuperar los datos en un servidor que funciona»).

El siguiente cambio en `main` volverá a desplegar lo último: para que la vuelta atrás dure, revierta también el cambio en `main`.

### Preparar un servidor

1. Como root, en un Debian o Ubuntu nuevo, con el contenido de `infrastructure/release/server-setup.sh`: `sh server-setup.sh "<clave pública del usuario de despliegue>"`. Instala Docker, crea el usuario `deploy` (entra solo con esa clave) y la carpeta `/srv/platform`, y deja abiertos solo SSH, HTTP y HTTPS.
2. En GitHub, las variables `PRODUCTION_SSH_HOST`, `PRODUCTION_SSH_USER` (`deploy`), `PRODUCTION_SSH_PATH` (`/srv/platform`) y `PRODUCTION_SSH_KNOWN_HOSTS` (salida de `ssh-keyscan <servidor>`, comprobada), y el secreto `PRODUCTION_SSH_KEY` (la clave privada de ese usuario). Si el servidor aloja varias instancias (una carpeta con su `.env` cada una), `PRODUCTION_SSH_PATH` las lista separadas por espacios y se despliegan una tras otra; si una falla, vuelve a su versión anterior y las siguientes no se tocan. Con el prefijo `STAGING_` se configura un segundo servidor, al que solo se despliega a mano.
3. El primer despliegue falla a propósito porque aún no hay `.env`: ya ha dejado los archivos en el servidor. Créelo allí, en `/srv/platform`: `sh infrastructure/release/init-env.sh <web-en> <web-es> <web-pt> <cms> <api> <correo> [imágenes]`. Genera los secretos y las direcciones públicas; complete a mano el correo saliente, los respaldos externos y las claves de las reseñas. Guarde una copia del `.env` fuera del servidor.
4. Apunte los dominios al servidor y vuelva a lanzar el flujo.

Sin las variables `PRODUCTION_SSH_*`, el flujo publica las imágenes y no despliega.

### Webs en un alojamiento aparte

El CMS, la API y la base corren en el servidor; las tres webs, en un alojamiento con cPanel y Node.js 26. El alojamiento no tiene que admitir SSH desde fuera: es él quien recoge cada versión.

1. Al terminar un despliegue sano, `infrastructure/hosting/package.sh` saca la web de su imagen firmada y la deja en `webs-fuera/`. El CMS la sirve en `/api/webs/release` y `/api/webs/package`, solo con `CMS_READER_SECRET`.
2. El cron del alojamiento ejecuta `update.sh`. Si la versión es otra, la baja, comprueba su suma y la instala en la carpeta de cada mercado, lo reinicia y comprueba que responde.
3. Si un mercado no responde, vuelve a su versión anterior, los siguientes no se tocan y esa versión no se reintenta: el aviso llega por el correo del cron. El flujo de GitHub no lo ve. Para reintentarla, borre `webs/.failed`.

Cada versión ocupa unos 1.300 archivos y 40 MB por mercado, y se guardan dos: unos 7.800 archivos y 240 MB en total. Compruebe antes el límite de archivos del alojamiento.

En el `.env` del servidor:

- `WEBS_PACKAGE=true`: cada despliegue deja el paquete listo. Para que las webs dejen de arrancar en el servidor, además, `COMPOSE_FILE=compose.yaml:infrastructure/release/compose.webs-fuera.yaml`.
- `WEB_URL_EN`, `WEB_URL_ES`, `WEB_URL_PT` y `WEB_REVALIDATE_URLS` (separadas por comas) con las direcciones de los subdominios. De ellas salen también los orígenes que admite el formulario. En el CMS, la «Dirección pública» de cada sitio tiene que ser la misma.
- `CMS_READER_SECRET`, imprescindible y de 32 caracteres o más: autoriza la descarga, y sin él el CMS cuenta el alojamiento como un solo visitante.

Lo que no es secreto puede ir en `infrastructure/release/webs.<carpeta>.env` (para `/srv/illapa`, `webs.illapa.env`): el despliegue lo copia al `.env` de esa instancia. Si una web responde también en otra dirección, añádala a `WEB_URLS_EXTRA` para que se admita su formulario.

En el alojamiento, una vez:

1. Cree los subdominios con su certificado, por ejemplo `en.`, `es.` y `pt.`.
2. En «Setup Node.js App», una aplicación por mercado: Node.js 26, modo «Production», carpeta `webs/illapa-en` (o `-es`, `-pt`), su subdominio y archivo de arranque `app.js`. No pulse «Run NPM Install»: la web ya lleva sus dependencias.
3. Copie `infrastructure/hosting/update.sh` en `webs/` y cree a su lado `webs.env`:

   ```sh
   HOSTING_SITES="illapa-en=https://en.ejemplo.com illapa-es=https://es.ejemplo.com illapa-pt=https://pt.ejemplo.com"
   HOSTING_INDEXABLE=""
   HOSTING_CMS_URL=https://cms.ejemplo.com
   HOSTING_API_URL=https://api.ejemplo.com
   HOSTING_IMAGE_SOURCES=https://sitio-anterior.example
   ```

   `HOSTING_IMAGE_SOURCES` es el `IMAGE_SOURCES` del servidor: sin él, el navegador bloquea las imágenes que siguen en
   otro dominio. Se omite si todas están en el CMS o en el servicio de imágenes, cuya dirección ya la da el CMS. Si el servidor usa `TURNSTILE_SITE_KEY` o `INDEXNOW_KEY`, repítalas
   como `HOSTING_TURNSTILE_SITE_KEY` y `HOSTING_INDEXNOW_KEY`: son claves públicas.

   Los dos secretos que necesita (`CMS_READER_SECRET` y `REVALIDATE_SECRET`) le llegan cifrados. Cree la clave allí y
   guarde la salida de la segunda orden, que es pública, en la variable `HOSTING_PUBLIC_KEY` de GitHub; vale desde el
   siguiente despliegue. La privada no sale del alojamiento:

   ```sh
   (umask 077 && openssl genrsa -out ~/webs/webs.key 3072)
   openssl rsa -in ~/webs/webs.key -pubout -outform DER | base64 -w0
   ```

   Sin esa clave también funciona escribiendo los dos secretos en `webs.env`, con permisos 600.

4. Ejecute `sh ~/webs/update.sh` y, si las webs responden, prográmelo cada cinco minutos en «Trabajos de cron»: `*/5 * * * * sh $HOME/webs/update.sh`. Indique allí un correo para los avisos. Desde entonces el propio guion se renueva con cada versión.

**Buscadores.** Las webs salen ocultas. `HOSTING_INDEXABLE="illapa-en"` en `webs.env` abre un mercado (varios, separados por espacios) en la siguiente ejecución del cron.

Tras el primer despliegue compruebe dos cosas: que la respuesta lleva `Strict-Transport-Security` (si falta, el alojamiento no envía `X-Forwarded-Proto`) y que dos visitantes no comparten el límite de páginas (`WEB_RATE_LIMIT`), lo que pasaría si no envía `X-Forwarded-For`. Si el alojamiento arranca varios procesos por web, un cambio publicado puede tardar en verse lo que dure `CMS_CACHE_SECONDS` (60 segundos).

### Servidor compartido con otros sitios

Si el servidor ya tiene su propio proxy inverso (por ejemplo, un panel de alojamiento con nginx en los
puertos 80 y 443), no se usa `compose.edge.yaml`: ese proxy termina TLS y reenvía cada dominio al puerto
local de su pieza. En el `.env`:

- `COMPOSE_FILE=compose.yaml` (o `compose.yaml:infrastructure/release/compose.solo-en.yaml` para publicar
  solo la web en inglés, con `INQUIRY_SITE_IDS=illapa-en` y `WEB_REVALIDATE_URLS=http://web-en:3000`).
- Puertos libres en `CMS_PORT`, `API_PORT`, `WEB_EN_PORT`, `WEB_ES_PORT`, `WEB_PT_PORT` y
  `PROMETHEUS_PORT`, y `COMPOSE_PROJECT_NAME` distinto si en el mismo servidor vive una segunda instancia.
- `TRUSTED_PROXY_HOPS=1` si el proxy entrega la IP del visitante como único valor de `X-Forwarded-For`,
  y en `INQUIRY_TRUSTED_PROXIES` la red de Docker por la que llega ese proxy.

El proxy debe tomar la IP del visitante solo de quien tiene delante (con Cloudflare, `CF-Connecting-IP`
desde sus redes), reenviarla como único valor de `X-Forwarded-For` y no añadir cabeceras de seguridad
propias: las ponen la web, el CMS y la API.

En local nada cambia: sin las variables `*_IMAGE`, `docker compose up -d --build` construye y usa las imágenes `platform-*:local`.
