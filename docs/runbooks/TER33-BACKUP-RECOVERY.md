# TER-33 — backup y recuperación verificables

Este procedimiento usa recursos desechables locales. No configura staging, DNS, TLS,
programación, alertas, cifrado de transporte o cifrado de almacenamiento.

El MVP rechaza una reversión de esquema que descartaría perfiles, configuración,
imágenes externas o evidencia de autorización/migración. Ese rechazo exige restaurar
una copia compatible; no se desactivan los guards para forzar el descenso. El job
`content-integration` ensaya el orden completo de dependencias dentro de una
transacción revertida y comprueba ese rechazo con datos poblados. El descenso y
reaplicación completos de DDL usan otra base desechable sin datos; las suites de
plantillas y perfiles verifican además sus migraciones pobladas compatibles. La
restauración del dump poblado debe conservar el digest de todas sus tablas y secuencias.

## Herramientas

Node 24.22.1, pnpm 11.28.11 y PostgreSQL 17 `pg_dump`, `pg_restore`, `psql`. Si el host no
tiene esas herramientas, o son de otra versión mayor, defina `ILLAPA_POSTGRES_CONTAINER` con
el nombre de un contenedor PostgreSQL 17: las herramientas se ejecutan dentro de él contra su
propio servidor, por lo que las URL deben apuntar a loopback y corresponder a ese contenedor.
`node --test tools/ops/rehearsal.test.mjs` ensaya respaldo, restauración y rechazos sobre una
base local desechable ya migrada; el job `verify` de CI lo ejecuta.
Los CLIs son JavaScript sin dependencias nuevas:

- `tools/ops/backup.mjs`: dump PostgreSQL custom y copia de `ILLAPA_MEDIA_DIR`.
- `tools/ops/verify-restore.mjs`: verifica el manifiesto y restaura solo en una base desechable.
- `tools/ops/schema-version.mjs`: compara migraciones del código con `payload_migrations`.

Los secretos se toman de variables de entorno. No pasan como argumentos de línea de
comandos ni se escriben en el manifiesto.

## Roles (TER-34)

Con la separación de roles, `backup.mjs` usa `DATABASE_URL` de `illapa_readonly` (solo lectura) y `verify-restore.mjs` usa `DESTINATION_DATABASE_URL` de `illapa_owner`. La restauración se hace con `--no-owner --no-privileges` y, al final, `verify-restore.mjs` ejecuta `illapa_apply_privileges()` si existe, de modo que `illapa_app` e `illapa_readonly` recuperan exactamente la matriz del esquema. Una restauración en un clúster nuevo requiere crear antes los roles con `infrastructure/database/roles.sql`. Ver [roles PostgreSQL](../security/DATABASE_ROLES.md). El respaldo excluye el esquema `illapa_vault` (clave de atestación, TER-34): tras restaurar, `illapa_apply_privileges()` recrea un vault vacío con un nonce de instancia nuevo y el propietario debe reinstalar la clave (`DATABASE_URL=<illapa_owner> pnpm --filter @illapa/cms attestation:key`); hasta entonces la base rechaza las decisiones del CMS y sus escrituras de identidad, incluido el inicio de sesión (cierre).

## Manifest y fallos

`backup.mjs --output <directorio> --maintenance-window` crea un directorio nuevo,
restringido a propietario, que nunca reemplaza uno existente. El manifiesto contiene:
versión, fecha, SHA-256 y tamaño del dump, nombres de migraciones aplicadas, conteos
por tabla y SHA-256/tamaño de cada archivo privado de medios.

La copia conjunta requiere detener escritores de CMS y jobs. El script no inventa RPO,
RTO ni retención: son decisiones pendientes.

## Contenedor desechable en Windows

```powershell
$env:ILLAPA_POSTGRES_CONTAINER = "illapa-ter33-pg"
$pgPassword = "ter33-local-only"
docker rm -f illapa-ter33-pg 2>$null
docker run -d --name illapa-ter33-pg -p 127.0.0.1:55437:5432 `
  -e POSTGRES_USER=illapa `
  -e POSTGRES_PASSWORD=$pgPassword `
  -e POSTGRES_DB=illapa_cms `
  postgres:17-alpine
docker exec illapa-ter33-pg pg_isready -U illapa -d illapa_cms

$env:DATABASE_URL = "postgresql://illapa:${pgPassword}@127.0.0.1:55437/illapa_cms"
$env:PAYLOAD_SECRET = "synthetic-ter33-secret-not-for-use"
pnpm --filter @illapa/cms migrate
```

Crear datos sintéticos y una media no publicada pueden hacerse con pruebas del CMS.
Para el ensayo mínimo se puede crear una media privada sintética:

```powershell
$env:ILLAPA_MEDIA_DIR = "C:\temp\illapa-ter33-media"
New-Item -ItemType Directory -Force $env:ILLAPA_MEDIA_DIR | Out-Null
Set-Content -Path (Join-Path $env:ILLAPA_MEDIA_DIR "fixture.txt") -Value "ter33 fixture"
```

El dump real no necesita depender de la aplicación y puede contener una base vacía
migrada. El siguiente respaldo exige una ventana de mantenimiento explícita:

```powershell
node tools/ops/backup.mjs --output C:\temp\illapa-ter33-backup --maintenance-window
node tools/ops/schema-version.mjs
node tools/ops/verify-restore.mjs --verify-only --backup C:\temp\illapa-ter33-backup
```

## Restauración desechable

Crear una base nueva vacía y añadir su atestación vinculada al OID real. El nombre
debe coincidir con `illapa_disposable_<32 hex>`. La atestación caduca en una hora.

```powershell
$clone = "illapa_disposable_" + ((-join (1..32 | % { '{0:x}' -f (Get-Random -Max 16) })) )
$pgPassword = "ter33-local-only"
docker exec illapa-ter33-pg createdb -U illapa $clone
$oid = docker exec illapa-ter33-pg psql -U illapa -d $clone -Atc "SELECT oid FROM pg_database WHERE datname=current_database()"
$expires = [DateTimeOffset]::UtcNow.AddHours(1).ToUnixTimeSeconds()
$json = "{`"purpose`":`"illapa-disposable`",`"databaseOid`":$oid,`"expiresAt`":$expires}"
# Por entrada estándar: Windows PowerShell 5.1 pierde las comillas de un argumento -c.
"COMMENT ON DATABASE $clone IS '$json';" | docker exec -i illapa-ter33-pg psql -U illapa -d $clone -v ON_ERROR_STOP=1

$env:DESTINATION_DATABASE_URL = "postgresql://illapa:${pgPassword}@127.0.0.1:55437/$clone"
$env:ILLAPA_RECOVERED_MEDIA_DIR = "C:\temp\illapa-ter33-recovered-media"
node tools/ops/verify-restore.mjs --backup C:\temp\illapa-ter33-backup --confirm-disposable
```

El respaldo copia solo los blobs (nombre = SHA-256), omite temporales de carga y falla si un
blob está dañado o si la base referencia uno ausente. La restauración exige un destino sin
objetos, valida el directorio de medios antes de tocar la base, compara el conjunto de tablas
y sus conteos y publica los medios de una sola vez. El conjunto requiere escritores detenidos:
`--maintenance-window` es una declaración del operador, no un bloqueo.

El directorio de respaldo y el destino deben ser de uso exclusivo del operador: las rutas se
verifican y después se abren de nuevo, por lo que otro usuario con escritura podría sustituir
archivos entre ambos pasos. El ensayo copia la base suministrada a una base propia y no la modifica.

La restauración comprueba:

1. checksum y tamaño del dump y de todos los archivos de medios;
2. base destino vacía y atestación desechable vigente;
3. `pg_restore --exit-on-error --no-owner --no-privileges`;
4. migraciones restauradas iguales al manifiesto;
5. conteos por tabla iguales al manifiesto;
6. todo hash del campo `media.manifest` referenciado existe en el respaldo.

El modo `--verify-only` no toca PostgreSQL ni medios.

## Versión de esquema

```powershell
node tools/ops/schema-version.mjs
```

Es de solo lectura. Códigos documentados:

| Código | Significado |
|---|---|
| `0` | código y base coinciden |
| `10` | hay migraciones pendientes del código |
| `11` | hay migraciones desconocidas en la base |
| `12` | hay pendientes y desconocidas (divergencia) |
| `2` | configuración o PostgreSQL no disponible |

El script no modifica `payload_migrations`, no aplica ni revierte migraciones.

## Casos negativos ejecutables

- Archivo corrupto: modificar una copia del dump o archivo de medio y ejecutar
  `verify-restore.mjs --verify-only`; debe terminar con checksum mismatch.
- Medio ausente: retirar un archivo respaldado y ejecutar el modo verify; debe
  terminar con media checksum mismatch o missing.
- Destino no vacío: crear una tabla en el clone desechable y ejecutar restauración;
  debe rechazar "Destination is not empty".
- Migración faltante: usar un DB sintético al que falte una migración del código y
  ejecutar `schema-version.mjs`; debe terminar con código 10.
- Backup existente: repetir `backup.mjs --output` para el mismo directorio; debe
  rechazar sin sobrescribir.

## Evidencia y limpieza

Conservar el manifiesto, salida resumida del script y logs redactados fuera de Git.
No registrar `DATABASE_URL`, `PAYLOAD_SECRET` ni `DESTINATION_DATABASE_URL`.

```powershell
docker rm -f illapa-ter33-pg
Remove-Item -Recurse -Force C:\temp\illapa-ter33-backup,C:\temp\illapa-ter33-media,C:\temp\illapa-ter33-recovered-media
```

## Qué probó y qué no

TER-33 de este entregable prueba PostgreSQL/Postgres 17 en un contenedor local,
dump custom consistente bajo ventana declarada, copia privada de medios, manifiesto,
checksums, restauración a base desechable atestada y comparación de esquema/filas.

No ejecuta ni acredita staging real, TLS de servicio, DNS, programación, alertas,
cifrado de backups o transporte, ni restauración fuera del host. No mide RPO/RTO,
retención ni disponibilidad. Esas decisiones quedan pendientes de aprobación.
