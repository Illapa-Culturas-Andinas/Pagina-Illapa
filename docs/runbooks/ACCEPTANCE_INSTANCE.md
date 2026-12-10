# Instancia de aceptación persistente

Tres modos, con identidades, bases y puertos separados:

| Modo | Herramienta | Credenciales | Uso |
|---|---|---|---|
| Desarrollo | `infra/local/cms/compose.yaml` | locales de desarrollo | programar |
| QA desechable | `infra/local/cms/clean-install.ps1` | solo en el proceso; se pierden al terminar | verificar una instalación vacía |
| Aceptación humana persistente | `infra/local/cms/acceptance.ps1` (+ `acceptance.lib.ps1`) | custodia local (abajo) | revisión funcional del responsable técnico |

## Custodia de secretos (modo 3)

`%LOCALAPPDATA%\Illapa\acceptance\<proyecto>\`:

- Cada secreto persistente es un archivo `*.dpapi` (Windows DPAPI, ligado al usuario de Windows). Nunca están en Git, en argumentos de procesos ni en los registros; cada comando los carga en el entorno del proceso, ejecuta Compose y los borra.
- La carpeta y todo su contenido tienen una ACL con **una única entrada** explícita (control total del usuario actual). La herramienta rechaza **junctions, enlaces simbólicos y cualquier punto de reanálisis** en la ruta, en sus ancestros y dentro de la custodia, antes de modificar nada; nunca recorre ni cambia ubicaciones fuera de ella.
- **`admin-credentials.txt` NO está cifrado**: es texto plano protegido solo por esa ACL, existe para entregar la contraseña inicial y no se imprime nunca. Procedimiento: lea el archivo, inicie sesión, **cambie la contraseña desde el panel** y ejecute `-Action forget-credentials` para borrar la copia. (La contraseña inicial deja de ser válida en cuanto se cambia; para verificar el inicio de sesión de una recuperación con las credenciales vigentes use `ILLAPA_RECOVERY_ADMIN_PASSWORD` y `-AdminEmail`, ver más abajo.)
- `adopt` nunca sobrescribe una custodia existente salvo con `-Force`. Con `-Force` **sí reescribe** los secretos DPAPI de esa custodia y su `identity.json` (los reemplaza por los leídos de los contenedores en ejecución); no hace copia previa de la custodia anterior, así que haga una copia manual si la necesita. Restricciones reales: solo para el proyecto Compose que corre ahora (comprueba la etiqueta de los dos contenedores y que la base coincida), nunca crea ni borra volúmenes, y la identidad resultante queda con `sha`/`adminEmail` = `unknown` hasta un `upgrade`.

Se mantiene: PostgreSQL sin puerto publicado, CMS solo en `127.0.0.1`, volúmenes con nombre, `PUBLIC_READ_SITE_IDS` vacío, sin correo, rol propietario separado del de ejecución, clave de atestación estable. No usa gestores de secretos externos. Antes de cualquier comando se exige un contexto Docker local (canalización con nombre) y se fija para toda la ejecución.

## Imágenes, migraciones y transiciones (O1, O4)

- Una imagen por SHA: `<proyecto>-cms:<sha12>`, etiquetada con `org.opencontainers.image.revision`. `acceptance.override.yaml` hace que `cms`, `migrate` y `provision` usen **la misma** etiqueta: el migrador no puede ser una imagen anterior.
- `upgrade` (desde un checkout limpio en el SHA publicado) sigue un diario de fases (`upgrade-journal.json`, escritura atómica):
  `planned → built → quiesced → backed-up → migrating → migrated → recreated → committed`.
  1. Valida que el contenedor en ejecución use exactamente la imagen registrada y conserva la anterior bajo `…:prev-<id>`.
  2. Construye el candidato, verifica etiqueta e ID.
  3. **Detiene el CMS** (suspende escrituras), hace una copia consistente y solo entonces migra.
  4. Tras migrar comprueba que **todas las migraciones que trae el checkout figuran como aplicadas** (por nombre; no es una auditoría del esquema real); recrea el CMS, comprueba que el contenedor ejecuta el ID candidato y **solo entonces** escribe `identity.json` (SHA, imagen, migraciones) de forma atómica.
- **Rollback de imagen** y **recuperación de esquema** son cosas distintas. Un fallo *antes* de `migrating` deja PostgreSQL intacto: se restaura la imagen anterior y se **comprueba** (`ROLLED_BACK_IMAGE_ONLY`; si no se puede comprobar, `ROLLBACK_UNVERIFIED`). Un fallo desde `migrating` puede haber cambiado el esquema: **la herramienta nunca arranca la imagen anterior** (`BLOCKED_SCHEMA_MAY_HAVE_CHANGED`). El estado del CMS en ese momento **no está garantizado como detenido**: la copia de seguridad lo detiene antes de migrar y no se vuelve a iniciar hasta recrearlo, de modo que un fallo durante la migración lo deja detenido; pero un fallo posterior a la recreación (p. ej. al registrar la identidad) puede dejarlo en ejecución con la imagen candidata sobre el esquema ya migrado. Compruebe siempre con `status` (imagen en ejecución, diario) antes de actuar. Las opciones son son `-Action reconcile -Resume` (hacia delante, idempotente) o `restore-instance` desde la copia previa en una instancia nueva.
- `up`, `recreate-cms` y `status` leen el diario: con un upgrade sin cerrar piden `reconcile`. Si el ID registrado no es el de la etiqueta se niegan a arrancar.
- Los compatibles-hacia-atrás de una migración no se asumen: arrancar una imagen anterior sobre un esquema nuevo solo ocurre por decisión humana explícita.

## Copias y recuperación (O2)

- `backup` detiene el CMS durante la captura (y lo reinicia), exige PostgreSQL listo y el volumen de medios existente, vuelca la base, archiva los medios (montaje de solo lectura), calcula el hash de cada archivo y escribe un **manifiesto al final** (proyecto, SHA, hashes, recuentos, migraciones). Sin manifiesto la copia está incompleta y se ignora. Con el CMS en marcha y sin detenerlo se rechaza salvo `-AllowLive`.
- `restore-check`: solo acepta copias de la carpeta de custodia (sin puntos de reanálisis), valida el manifiesto (proyecto y campos) y todos los hashes, restaura la base en un PostgreSQL **sin red** con `pg_restore --exit-on-error`, compara recuentos y lista de migraciones, extrae los medios en un **volumen aislado** y recalcula el hash de cada archivo. Todos los recursos auxiliares llevan etiquetas de propiedad y de ejecución; solo se elimina lo que las lleva.
- `restore-instance -NewProject … -NewDatabase … -NewHostPort …`: recuperación funcional en una **instancia nueva** (identidad, volúmenes y contraseñas de base propios; mismas claves de atestación y de Payload porque los datos están ligados a ellas): restaura la base y los medios, arranca el CMS con la imagen del SHA, inicia sesión con las credenciales originales, lee sitios por la API y compara el contenido editorial.
- Todos los comandos de Docker, copia, consulta y restauración comprueban su código de salida (`Invoke-Docker`); una espera agotada es un error.
- Una sola operación mutante por proyecto a la vez (archivo `operation.lock` con acceso exclusivo en la custodia). `backup` se niega mientras exista un diario de upgrade sin cerrar, para no capturar un estado intermedio ni sustituir a la copia previa al upgrade.
- `restore-instance` abre la copia con la imagen del **SHA del manifiesto** (si no está disponible, se niega), solo escribe en volúmenes que no existían y, si falla **conserva todo** (volúmenes, custodia y evidencia del intento; solo detiene los contenedores cuya etiqueta de proyecto está verificada y no borra nada automáticamente; nunca `down -v`, `volume rm` ni `prune`). Para verificar el inicio de sesión con credenciales vigentes (por ejemplo tras cambiar la contraseña inicial) defina la variable de entorno `ILLAPA_RECOVERY_ADMIN_PASSWORD` (nunca como argumento) y pase `-AdminEmail`; sin credenciales el resultado es `DATA_RECOVERED_LOGIN_NOT_VERIFIED`, no una recuperación funcional.
- `reconcile -Resume` exige el checkout del SHA objetivo, no rebaja nunca la fase registrada (un fallo tras `migrating` es siempre `BLOCKED_…`, jamás un rollback de imagen) y vuelve a comprobar CMS e imagen antes de registrar el éxito. El diario y la identidad se reemplazan con `File.Replace`: un fallo conserva el contenido anterior.

## Comandos (PowerShell de Windows, desde `infra/local/cms`)

```powershell
# Primera vez (árbol limpio en el SHA publicado). `init` rechaza, antes de crear secretos o arrancar PostgreSQL, cualquier custodia (también parcial), contenedor, red o volumen preexistente de esa identidad y reserva la identidad con el mismo bloqueo que clean-install.ps1; ante una custodia parcial de un intento anterior fallido, elija otra identidad y revise la anterior a mano.
.\acceptance.ps1 -Action init -Project illapa-clean-<nombre> -Database illapa_clean_<12+alfanum> -HostPort 55730 -AdminEmail <correo>
# Después, desde cualquier sesión nueva:
.\acceptance.ps1 -Action up|stop|status|recreate-cms|backup|restore-check -Project illapa-clean-<nombre>
.\acceptance.ps1 -Action upgrade   -Project illapa-clean-<nombre>      # checkout limpio en el SHA nuevo
.\acceptance.ps1 -Action reconcile [-Resume] -Project illapa-clean-<nombre>
.\acceptance.ps1 -Action restore-instance -Project <origen> -NewProject <destino> -NewDatabase <base> -NewHostPort <puerto>
.\acceptance.ps1 -Action forget-credentials -Project illapa-clean-<nombre>
# Instalación anterior sin custodia (copia sus secretos desde sus contenedores en marcha)
.\acceptance.ps1 -Action adopt -Project <proyecto> -Database <base> -HostPort <puerto>
```

No existe `cleanup`: borrar una instancia de aceptación es una decisión humana explícita.

## Pruebas

`infra/local/cms/acceptance.tests/acceptance.tests.ps1` (paso «Verify the persistent acceptance tool» del job `clean-install-safeguards` de CI, Windows PowerShell 5.1, sin Docker): parte 1 prueba la biblioteca (comando Docker fallido, propiedad de recursos, junctions, ACL, esquema, fases); parte 2 ejecuta la herramienta real contra un `docker` simulado que registra cada llamada: build fallido, migrador/etiqueta distintos, migración fallida y recuperación hacia delante, fallo al escribir la identidad, rollback verificado y no verificable, `pg_dump`/`docker cp`/`pg_restore` fallidos, PostgreSQL que no responde, volumen de medios ausente, manifiesto manipulado, recursos ajenos, contexto Docker remoto y custodia tras una junction. Las recuperaciones reales (`restore-check`, `restore-instance`, `upgrade` con Docker) se ejecutan a mano sobre instancias desechables, nunca sobre la humana.

## Alcance de lo comprobado

Reinicio de contenedores, recreación del contenedor CMS, arranque desde una sesión nueva de PowerShell sin variables heredadas, reinicios del motor de Docker y persistencia de datos. No se ha ejecutado un reinicio completo de Windows.
