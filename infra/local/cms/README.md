# Instalación limpia del CMS en Docker Desktop (TER-36)

El proyecto ejecuta Payload CMS y PostgreSQL para uso local en Windows. Requiere Docker Desktop con WSL2, contenedores Linux y Compose con soporte de `!reset` (2.24.4 o posterior). La imagen usa Node 24.22.1 y pnpm 11.28.11, e instala las dependencias del lockfile en Linux. PostgreSQL usa la línea 17. El CMS escucha en loopback del host y PostgreSQL solo en la red privada de Compose.

For a uniquely identified clean-install/acceptance environment, use the [strict disposable runbook](../../../docs/runbooks/CLEAN_INSTALL.md). It does not reuse the local project, volume names or port 3001 and does not run fixtures or test seeds.

**Requirements:** Windows 10/11 with WSL2, Docker Desktop with Linux containers and Compose v2, enough free disk/RAM for Next.js and PostgreSQL. Image versions: Node `24.22.1-bookworm-slim`, pnpm `11.28.11`, PostgreSQL `17-alpine`; the workspace `pnpm-lock.yaml` pins Payload `3.93.0` / Next.js `16.3.3`. No need to install local PostgreSQL, pnpm or Node for this workflow.

## 1. Reservar un proyecto y generar secretos

Abra PowerShell 5.1 o 7 desde la raíz del checkout del SHA que va a probar. Use un nombre de proyecto y puerto exclusivos. El siguiente ejemplo usa el puerto 3001. Si está ocupado, elija un puerto libre asignado a esta instalación.

```powershell
$project = 'illapa-cms-acceptance-local'
$cmsPort = 3001
$privateDir = Join-Path $env:LOCALAPPDATA "illapa-cms/$project"
$envFile = Join-Path $privateDir 'cms.env'
$compose = @('-p', $project, '--env-file', $envFile, '-f', 'infra/local/cms/compose.yaml')

if (-not (Test-Path infra/local/cms/compose.yaml)) { throw 'Abra PowerShell en la raíz del repo' }
docker compose version
docker info --format '{{.OSType}}'
if ($LASTEXITCODE -ne 0) { throw 'Inicie Docker Desktop' }
if (Get-NetTCPConnection -LocalPort $cmsPort -State Listen -ErrorAction SilentlyContinue) {
  throw "El puerto $cmsPort ya está ocupado"
}
$containers = docker ps -aq --filter "label=com.docker.compose.project=$project"
if ($LASTEXITCODE -ne 0) { throw 'No se pudo inventariar el proyecto' }
$volumes = docker volume ls -q --filter "label=com.docker.compose.project=$project"
if ($LASTEXITCODE -ne 0 -or $containers -or $volumes -or (Test-Path -LiteralPath $envFile)) {
  throw 'Elija un proyecto nuevo. Para continuar uno existente, conserve su archivo y volúmenes.'
}
$overrides = Get-ChildItem Env: | Where-Object Name -Match '^(COMPOSE_|POSTGRES_PASSWORD$|PAYLOAD_SECRET$|ILLAPA_DB_|ILLAPA_ATTESTATION_|CMS_HOST_PORT$|PUBLIC_READ_SITE_IDS$|CMS_API_DOCS_)'
if ($overrides) { throw 'Use una sesión PowerShell sin variables que sobrescriban el archivo local' }

New-Item -ItemType Directory -Path $privateDir -Force | Out-Null
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
function New-Hex([int]$size) {
  $bytes = New-Object byte[] $size
  $rng.GetBytes($bytes)
  [BitConverter]::ToString($bytes).Replace('-', '').ToLowerInvariant()
}
try {
  @(
    "POSTGRES_PASSWORD=$(New-Hex 24)"
    "PAYLOAD_SECRET=$(New-Hex 48)"
    "ILLAPA_DB_OWNER_PASSWORD=$(New-Hex 24)"
    "ILLAPA_DB_APP_PASSWORD=$(New-Hex 24)"
    "ILLAPA_DB_READONLY_PASSWORD=$(New-Hex 24)"
    "ILLAPA_ATTESTATION_KEY_ID=local-$(New-Hex 4)"
    "ILLAPA_ATTESTATION_KEY=$(New-Hex 32)"
    "CMS_HOST_PORT=$cmsPort"
    "PUBLIC_READ_SITE_IDS="
  ) | Set-Content -LiteralPath $envFile -Encoding ascii
} finally {
  $rng.Dispose()
}
```

Guarde el archivo fuera del repositorio, bajo el perfil del operador. Conserve una copia en el gestor de secretos autorizado. Quien controle el host Docker puede inspeccionar el entorno de los contenedores. Use `docker compose config --quiet` para validar sin imprimir credenciales.

## 2. Aplicar el esquema y la clave

```powershell
docker compose @compose config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose inválido' }
docker compose @compose build cms
if ($LASTEXITCODE -ne 0) { throw 'Falló la construcción del CMS' }
docker compose @compose up -d --wait postgres
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL no está listo' }
docker compose @compose --profile ops run --rm migrate pnpm --filter @illapa/cms db:preflight
if ($LASTEXITCODE -ne 0) { throw 'Preflight fallido. Conserve el volumen para diagnóstico.' }
docker compose @compose --profile ops run --rm migrate
if ($LASTEXITCODE -ne 0) { throw 'Falló la migración o la instalación de la clave de atestación' }
```

El primer arranque de PostgreSQL crea `illapa_cms` y ejecuta [roles.sql](../../../infrastructure/database/roles.sql). El servicio temporal `migrate` usa `illapa_owner` para aplicar el esquema y luego ejecuta `attestation:key`. Puede repetirse con el mismo SHA y archivo de secretos. Las migraciones ya aplicadas se conservan y se vuelve a comprobar la instalación de la misma clave. El runtime usa `illapa_app`, sin propiedad ni DDL. Los respaldos usan `illapa_readonly`.

## 3. Aprovisionar el administrador y arrancar el CMS

Use la cuenta del operador autorizado y una contraseña aleatoria, exclusiva, de al menos 20 caracteres, guardada en su gestor de contraseñas.

```powershell
$env:ILLAPA_ADMIN_EMAIL = Read-Host 'Correo del administrador inicial'
$secure = Read-Host 'Contraseña inicial (mínimo 20 caracteres)' -AsSecureString
try {
  $env:ILLAPA_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secure).Password
  docker compose @compose run --rm -T -e ILLAPA_ADMIN_EMAIL -e ILLAPA_ADMIN_PASSWORD cms pnpm --filter @illapa/cms admin:provision
  if ($LASTEXITCODE -ne 0) { throw 'Aprovisionamiento rechazado. Consulte el diagnóstico seguro del CLI.' }
} finally {
  Remove-Item Env:ILLAPA_ADMIN_EMAIL, Env:ILLAPA_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  $secure.Dispose()
}
docker compose @compose up -d --wait --wait-timeout 300 cms
if ($LASTEXITCODE -ne 0) { throw 'El CMS no está listo' }
docker compose @compose ps
```

El CLI ejecuta el alta con `illapa_app` y atestación, bajo un bloqueo PostgreSQL. Si ya existe un usuario, el comando devuelve error y conserva cuentas, credenciales y auditoría. El CMS impide crear el administrador mediante registro público. El Compose local carece de un adaptador de entrega de correo y Payload puede escribir el correo de recuperación en la consola. Mantenga el restablecimiento fuera de este procedimiento y trate los logs locales como datos restringidos. Ante pérdida de acceso, preserve la instalación y siga el procedimiento de recuperación de cuentas autorizado.

## 4. Verificar y registrar la instalación

1. Abra `http://127.0.0.1:<puerto>/admin` con el puerto reservado. Inicie sesión y verifique que puede acceder al panel como administrador global. El selector de sitio puede estar vacío.
2. Ejecute las consultas de verificación antes de que el operador ingrese contenido. El archivo SQL usa una transacción de solo lectura y devuelve recuentos, roles e identificadores internos. El fallo de una comprobación produce un código de salida distinto de cero.
3. Detenga ambos servicios y vuelva a iniciarlos cuando quiera comprobar la persistencia. Verifique el mismo identificador de administrador, recuento de migraciones y evento de alta. Inicie sesión de nuevo.

```powershell
function Test-CleanCms {
  Get-Content -Raw infra/local/cms/verify-clean.sql |
    docker compose @compose exec -T postgres sh -c 'PGPASSWORD="$ILLAPA_DB_APP_PASSWORD" psql -X -h 127.0.0.1 -U illapa_app -d illapa_cms -v ON_ERROR_STOP=1 -f -'
  if ($LASTEXITCODE -ne 0) { throw 'Falló la verificación de instalación limpia' }
}
git rev-parse HEAD
docker compose @compose ps -a
docker volume ls --filter "label=com.docker.compose.project=$project"
Test-CleanCms
docker compose @compose stop cms postgres
if ($LASTEXITCODE -ne 0) { throw 'Falló la detención de servicios' }
docker compose @compose up -d --wait --wait-timeout 300 cms
if ($LASTEXITCODE -ne 0) { throw 'Falló el reinicio' }
Test-CleanCms
```

La base `illapa_cms` de cada proyecto vive en `<proyecto>_cms_pgdata`. Los archivos privados de Medios se guardan en `<proyecto>_governed_media`. Los volúmenes `cms_pnpm_store`, `cms_root_modules`, `cms_app_modules` y `cms_next` se usan para dependencias Linux y archivos generados. Registre SHA, nombre del proyecto, puerto, contenedores, nombres de los volúmenes y resultado, sin incluir credenciales, cookies o tokens.

La instalación contiene el catálogo de capacidades, los tres presets de rol de sitio y el usuario administrador con su evento real de alta. Las definiciones de componentes y perfiles vienen del código. Se inicia sin sitios, membresías, concesiones, roles personalizados, categorías, páginas, plantillas, medios o ajustes comerciales. Con la allowlist vacía, una solicitud pública válida de v1/v2 devuelve 503. El workflow Docker incluye la verificación de instalación. La aceptación funcional requiere una instancia limpia basada en el SHA final integrado.

### Crear un sitio de manera explícita

En el panel, abra **Configuración → Sitios y mercados → Crear nuevo** con la cuenta administradora (o con `sites.manage`). Defina el identificador inmutable `siteId` en minúsculas, el nombre administrativo, el mercado y el idioma principal. Guarde en **Borrador** con la lista de dominios vacía. Para operar sobre ese sitio, selecciónelo en el encabezado y cree el contenido y los accesos requeridos. La activación de exposición pública y cualquier configuración SEO productiva siguen su autorización específica.

### Registrar la web de un sitio (HU-00)

En la ficha del sitio, **URL del frontend** guarda el origen donde está desplegada su web, por ejemplo `http://localhost:3000` o `https://www.ejemplo.com`: sin ruta, consulta ni credenciales. `http` solo se admite para `localhost`, `127.0.0.1` y `[::1]`; los dominios exigen `https` y las demás direcciones IP se rechazan. Es un dato distinto de **Dominios previstos**. Requiere `sites.manage`.

Al guardar un cambio de esa URL, el CMS consulta `GET <origen>/api/identity/` (5 s como máximo, sin seguir redirecciones) y solo guarda si la web responde como frontend de Illapa y declara servir ese `siteId`. Los tres sitios actuales comparten un mismo frontend, que los declara en `/`, `/es/` y `/pt/`. Si la web está caída se pueden seguir editando los demás datos del sitio y vaciar la URL. Cada cambio queda en **Auditoría de accesos** con actor, fecha, sitio, URL anterior y nueva, y no se puede alterar.

**Límite conocido.** El filtro de direcciones privadas se aplica al texto de la URL, no al DNS: un dominio `https` cuyo DNS apunte a una IP privada o interna no se detecta, porque el CMS no resuelve el nombre antes de consultar. El riesgo queda acotado porque solo quien tiene `sites.manage` puede provocar la consulta, es una única petición `GET` a la ruta fija `/api/identity/` sin redirecciones, con límite de tiempo y de tamaño, y el contenido remoto nunca se muestra ni se guarda: el resultado es solo «válida» o un mensaje redactado por el CMS. Si el CMS se despliega en una red con servicios internos sensibles, restrinja su salida en la red.

Un sitio no se puede duplicar (el identificador es único y la URL se comprueba por sitio): cree el sitio nuevo y registre su URL en su ficha. Si la autorización está ocupada por otra operación durante más de 3 s, la comprobación responde 503 con un mensaje para reintentar en lugar de quedarse esperando.

El CMS de este Compose corre dentro de un contenedor, donde `localhost` no es este equipo. Guarde la URL que usa el navegador (`http://localhost:3000`): para la consulta, el servicio `cms` sustituye el host de las direcciones locales por `ILLAPA_LOCAL_FRONTEND_HOST` (por defecto `host.docker.internal`, declarado en `extra_hosts`) y conserva el puerto. El frontend debe escuchar en una interfaz alcanzable desde Docker (`pnpm --filter @illapa/web dev` lo hace). Con el CMS fuera de Docker no defina la variable. `clean-install.compose.yaml` (QA desechable y aceptación) la recibe igual, con el mismo valor por defecto y el mismo `extra_hosts`.

### Ver la página publicada desde el CMS (HU-01)

Al comprobar la web, el CMS guarda también la **Ruta base en el frontend** que esa web declara para el sitio (`/`, `/es/`, `/pt/`). Es un campo de solo lectura: nunca se toma del formulario, se vacía con la URL y queda en **Auditoría de accesos** junto a la URL (ruta base anterior y nueva). Con ella, el listado de **Páginas** ofrece **Ver** en cada página con versión publicada (un panel con la página servida por la web y el enlace **Abrir en pestaña nueva**) y el editor la muestra junto al formulario, plegable. La dirección la compone el servidor: URL del frontend + ruta base + ruta publicada.

- **Sitios registrados antes de HU-01:** tienen URL pero no ruta base, y **Ver** aparece deshabilitado con ese motivo. Abra la ficha del sitio y guárdela con la misma URL: el CMS vuelve a comprobar la web y guarda la ruta base. Si la web no responde en ese momento, el guardado se rechaza con el motivo; los cambios que no envían la URL (API) no se comprueban.
- **Ruta base desfasada:** el CMS no vigila la web. Si el frontend cambia la ruta base de un sitio, **Ver** apunta a la anterior hasta que se vacíe la URL del sitio y se vuelva a guardar.
- **Web caída o que no admite marcos:** el CMS sigue funcionando; el recuadro muestra el error del navegador o queda en blanco, y el enlace a una pestaña nueva sigue disponible. Un marco no permite detectar el bloqueo: si el alojamiento de la web añade `X-Frame-Options` o `frame-ancestors`, deberá permitir el origen del CMS (pendiente de RF-21 y HU-04).
- **Sin URL, sin ruta base, sin versión publicada o ruta reservada por la web:** **Ver** queda deshabilitado y explica por qué.

## Uso, diagnóstico y recuperación

- Reanude el mismo proyecto con las variables del paso 1, el mismo archivo externo de secretos y `docker compose @compose up -d --wait --wait-timeout 300 cms`. Use `docker compose @compose stop cms postgres` para detenerlo conservando los volúmenes. `down -v`, `volume prune` y los comandos de reset pueden destruir datos.
- Consulte `docker compose @compose ps -a` y `docker compose @compose logs --tail 60 cms postgres` localmente. Revise los logs antes de compartirlos. Si cambia el lockfile, reconstruya con `docker compose @compose build cms` y recree el servicio. Revise los cambios en `apps/cms/next-env.d.ts` que pueda generar el modo de desarrollo antes de hacer commit.
- Swagger está deshabilitado por defecto. Para una sesión local de documentación, configure `CMS_API_DOCS_ENABLED=true`, `CMS_API_DOCS_BASIC_USER` y `CMS_API_DOCS_BASIC_PASSWORD` en el archivo externo de secretos y recree `cms`. Compruebe que `/api-docs` responde 401 sin credenciales antes de usar la ruta autenticada.
- Ante un fallo durante el alta, verifique si se creó una cuenta antes de reintentar. Si falla el acceso tras la instalación, confirme el proyecto y la clave instalada. Ejecute el preflight antes de `migrate` y reinstale la clave de atestación tras restaurar un respaldo. Los cambios en contraseñas del archivo externo no actualizan los roles de un volumen existente. Para actualizar una instalación anterior a la separación de roles o rotar credenciales, siga [Roles PostgreSQL](../../../docs/security/DATABASE_ROLES.md).
- Antes de actualizar una instalación con datos, detenga las escrituras y conserve un respaldo consistente de PostgreSQL y Medios. Ensaye el preflight, las migraciones y la restauración en un clon aislado. El [runbook TER-33](../../../docs/runbooks/TER33-BACKUP-RECOVERY.md) verifica el respaldo, la restauración y sus evidencias. Tras restaurar, instale la clave de atestación correspondiente con el propietario y arranque con el rol runtime. Para la transición de registros comerciales anteriores use el [runbook de migración editorial](../../../docs/runbooks/LEGACY_CONTENT_MIGRATION.md).
- Mantenga fixtures, seeds, Playwright y ensayos de rollback en proyectos, bases y volúmenes desechables distintos. Reserve la instalación de aceptación al operador y detenga los escritores automáticos antes de entregarla. El [runbook PostgreSQL](../../../docs/runbooks/POSTGRESQL.md) describe los controles de `down` para clones.
