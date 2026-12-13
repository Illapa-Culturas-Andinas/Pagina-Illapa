# CMS clean install y aceptación desechable

Este procedimiento crea una instalación limpia independiente para comprobar el modelo funcional actual del CMS. No usa ni modifica:

- el Compose local existente;
- los puertos conocidos `3001`, `55470`, `55440`, `3101`, `55601`, `3111`, `55611`, `3121`, `55621` o `3131`;
- bases, volúmenes, credenciales o servicios de aceptación, QA o producción;
- datos de ejemplo, usuarios de fixtures, sitios, categorías, páginas, plantillas o medios.

El entorno se identifica por un proyecto Compose único, una base PostgreSQL única, seis volúmenes nombrados y un puerto TCP libre. Las credenciales generadas o introducidas se mantienen en el proceso PowerShell y se entregan a Compose como secretos basados en variables de entorno. Compose los materializa bajo `/run/secrets`; los wrappers los leen y exportan al proceso del servicio. Por tanto, siguen presentes en memoria y en el entorno de proceso dentro del contenedor, y son accesibles al daemon y al administrador del host. No se guardan en archivos del repositorio ni se pasan como argumentos de comandos. Docker local no es una bóveda de secretos.

Antes de inventariar o modificar recursos, el script fija el contexto Docker seleccionado para todos los comandos y exige un endpoint Windows local `npipe://`. Rechaza `DOCKER_CONTEXT`, `DOCKER_HOST` y las variables de TLS que podrían redirigir las operaciones a otro daemon.

## Versiones verificables

- Node 24.22.1;
- pnpm 11.28.11;
- Docker Desktop / Engine con Compose v2.26 o posterior (secrets desde variables de entorno);
- PostgreSQL 17 Alpine;
- Payload 3.93.0;
- Next.js 16.3.3.

## Inicio desde PowerShell

Desde la raíz del repositorio:

```powershell
Set-Location <repositorio-illapa>
$node = 'C:\Users\User\AppData\Local\illapa-qa\tools\node-v24.22.1-win-x64\node.exe'
& $node scripts/harness/instance-gate.mjs preflight --path . --family copilot --role implementer --unit cms-clean-install --required illapa-cms-editorial,illapa-documentation,illapa-testing-qa,illapa-security-review

powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 -Action setup
```

El script comprueba Docker, Compose y sus inventarios con errores fail-closed, toma un bloqueo local para el identificador, verifica que el puerto esté libre y exige que el proyecto, sus contenedores, la red y los seis volúmenes aún no existan. La disponibilidad del puerto se vuelve a validar al enlazar el contenedor; si otro proceso lo ocupa durante la carrera, el arranque falla y no se detiene ningún proyecto existente. PostgreSQL debe responder por TCP antes de migrar y la base debe estar vacía. Después solicita:

1. un correo sintético para el administrador inicial;
2. una contraseña de al menos 20 caracteres mediante `SecureString`.

La contraseña no se imprime. El script usa `admin:provision`, que exige la colección `users` vacía y crea solamente un usuario con rol `administrator`. La CLI no crea membresías, permisos globales, sitios ni contenido.

No se crean páginas ni sitios automáticamente. Para una ejecución automatizada sin interacción, `-UseGeneratedAdmin` crea únicamente una cuenta sintética en memoria:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 -Action setup -UseGeneratedAdmin
```

Para conservar el CMS activo durante una aceptación manual, use `-KeepRunning`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 -Action setup -KeepRunning
```

El script muestra `PROJECT`, `DATABASE`, `HOST_PORT` y `HEAD` antes de crear recursos, para que una interrupción deje identificadores de diagnóstico. Anote esos valores. `-KeepRunning` mantiene los contenedores activos; al terminar el script se borran las variables secretas locales, pero los secretos montados siguen ligados a los contenedores ya creados. `status`/`verify` usan valores temporales solo para interpolar Compose y no recrean servicios. `status` muestra también los contenedores detenidos. No intente reiniciar ni recrear un contenedor existente con secretos distintos. Si el host se reinicia y el entorno ya no es utilizable, elimine solo la identidad comprobada con `cleanup` y cree otra instalación. El flujo HTTP público no se habilita: `PUBLIC_READ_SITE_IDS` queda vacío.

## Qué significa clean install

### Migraciones

Las migraciones crean tablas, tipos, índices, funciones, triggers, capacidades técnicas, roles SQL y la guardia de integridad. Pueden crear filas técnicas obligatorias como `illapa_authority_guard`, catálogos de capacidades y roles presets. Esas filas no son contenido editorial.

### Bootstrap

Solo `admin:provision` crea un administrador inicial. Es una operación CLI confiable, no un endpoint REST ni una semilla automática. Rechaza instalaciones donde `users` ya tenga filas.

### Fixtures y test seeds

Los archivos bajo `apps/cms/test/**`, las pruebas de rendimiento y los scripts `*-fixture` son fixtures/test seeds. No se ejecutan por este procedimiento y no son parte de la migración. Requieren base desechable explicitamente marcada y deben conservarse fuera de cualquier base persistente.

Los ejemplos `test/ter40-fixture.ts`, `test/unified-e2e-setup.ts` y equivalentes crean sitios, usuarios sintéticos, membresías, categorías o páginas solo dentro de suites de prueba. Nunca se invocan por `setup`.

## Verificación antes y después

Antes de migrar, el script exige cero tablas de usuario en la base nueva. El script comprueba que las migraciones crearon el marcador de Payload antes de aprovisionar al administrador. La verificación soportada tras el bootstrap es:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 `
  -Action verify -Project <PROJECT> -Database <DATABASE>
```

La verificación debe ejecutarse mientras el contenedor PostgreSQL está activo. El script valida el nombre de la base dentro del proyecto Compose registrado y verifica que exista exactamente un administrador global:

```text
users=1
memberships=0
global_grants=0
sites=0
categories=0
pages=0
templates=0
media=0
tours=0
destinations=0
experiences=0
articles=0
declarative_definitions=0
declarative_entries=0
declarative_exposures=0
```

`users=1` y `administrators=1`; los demás valores deben ser cero. No se requieren otros usuarios ni concesiones. El script falla ante tablas omitidas, claves repetidas, resultados desconocidos o conteos distintos. Las definiciones registradas de componentes son código/versionadas, no filas editoriales:

- `packages/contracts/components-v1.ts` define el catálogo técnico permitido;
- `apps/cms/src/editorial/components.ts` aplica las reglas;
- las migraciones crean el esquema técnico de Plantillas/Componentes;
- no se crea ninguna plantilla, instancia, sección, categoría, página, medio ni exposición.

`status` y `verify` inicializan valores temporales de interpolación para inspeccionar el proyecto, pero no reinician ni recrean contenedores. La verificación requiere PostgreSQL ejecutándose; un Compose detenido debe informarse como detenido, no como una instalación vacía. No uses comandos `docker compose` raw para recrear servicios en una nueva sesión, porque las variables fuente de los secretos no se persisten.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 `
  -Action status -Project <PROJECT>
```

## Crear sitios explícitamente

Después de una clean install, no se crean sitios automáticamente. Un administrador global puede crearlos mediante la operación administrativa o por configuración aprobada; no use fixtures ni dominios candidatos. Ejemplo conceptual de datos sintéticos, sin ejecución automática:

```text
siteId=<identificador-nuevo>
name=<nombre-sintético>
primaryLocale=<locale-aprobado>
market=<market-aprobado>
status=draft
```

No active dominios, DNS, `PUBLIC_READ_SITE_IDS`, indexación, canonicals ni redirecciones. El sitio activo solo tiene efecto editorial y nunca amplía permisos.

## Administración segura

- use una cuenta y contraseña únicas de la sesión;
- no coloque la contraseña en `.env`, Compose, scripts, logs o comandos shell;
- no reutilice credenciales de QA/producción;
- el CMS usa `illapa_app`; migraciones usan `illapa_owner`;
- no habilite Swagger ni public reads en este entorno desechable;
- no comparta la sesión del navegador ni exporte JWT/cookies.

## Troubleshooting

| Síntoma | Comprobación |
|---|---|
| puerto ocupado | el script elige el rango `55720-55999`; no use puertos conocidos ni `3001` |
| proyecto o volumen existente | cambie de identidad; no reutilice ni elimine volúmenes ajenos |
| contexto Docker remoto o variables de endpoint | seleccione Docker Desktop local y quite `DOCKER_CONTEXT`, `DOCKER_HOST` y variables TLS antes de ejecutar |
| inventario Docker falla o JSON no parsea | el script aborta antes de operar; repare Docker y vuelva a inspeccionar, no limpie manualmente |
| etiquetas de contenedor, red o volumen no coinciden | el script aborta antes de eliminar el recurso; no fuerce la limpieza |
| preflight encuentra tablas | detenga el flujo; el script requiere una base completamente nueva |
| `admin:provision` rechaza | existe al menos un usuario; no reinicie ni resetee una base existente |
| CMS no responde `/admin` | revise `clean-install.ps1 -Action status -Project <PROJECT>`; si requiere logs, use `docker logs <PROJECT>-cms-1 --tail 80` |
| migración o attestation falla | revise logs sin imprimir variables/secretos; conserve el proyecto para diagnóstico |
| se creó un sitio/contenido inesperado | detenga y limpie solo el proyecto identificado |

No use `migrate:down` como limpieza de este flujo. Down require identidad desechable y opt-in separado `ILLAPA_ALLOW_DESTRUCTIVE_DOWN`; no es un reemplazo seguro de la eliminación exacta del proyecto.

## Limpieza estricta

La limpieza inspecciona el registro del proyecto, la etiqueta de archivo Compose de cada contenedor y las etiquetas de cada red y volumen antes de actuar. Elimina contenedores únicamente por los IDs inventariados y verificados; nunca usa `compose down` ni `--remove-orphans`, que podrían abarcar contenedores ajenos. Elimina exactamente:

- los contenedores del proyecto identificado;
- la red privada `backend` cuando esté vacía y validada;
- los seis volúmenes nombrados derivados de ese proyecto;
- ninguna base o volumen externo al prefijo.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File infra/local/cms/clean-install.ps1 `
  -Action cleanup -Project <PROJECT> -Database <DATABASE>
```

También retira la red `backend` solo cuando su nombre y etiquetas corresponden al proyecto y ya no tiene contenedores conectados. Luego elimina individualmente solo los volúmenes existentes cuya etiqueta `com.docker.compose.project` y `com.docker.compose.volume` coinciden con la identidad verificada. Si un proyecto aún tiene contenedores pero no está registrado, si la configuración asociada no coincide, si el inventario falla o si alguna etiqueta es inesperada, se aborta antes de eliminar esos recursos. Si una ejecución anterior se interrumpió después de retirar los contenedores, la limpieza puede reanudarse sin registro Compose: valida los nombres y etiquetas de los recursos restantes antes de eliminarlos.

La limpieza no usa `docker compose down`, `docker volume prune`, `docker system prune`, reset, migrate down, ni variaciones globales. Confirme el `PROJECT` antes de ejecutar.

## Evidencia mínima

Conserve fuera del repositorio y sin secretos:

1. salida `PROJECT`, `DATABASE`, `HOST_PORT`, `HEAD`, versiones y hora UTC;
2. salida de `db:preflight`, migrations y attestation;
3. consulta de conteos editoriales;
4. estado HTTP de `/admin` y salida de `docker compose ps`;
5. comando de limpieza y confirmación de contenedores/red/volúmenes removidos.
