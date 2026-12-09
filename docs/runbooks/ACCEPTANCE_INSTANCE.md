# Instancia de aceptación persistente

Tres modos, con identidades, bases y puertos separados:

| Modo | Herramienta | Credenciales | Uso |
|---|---|---|---|
| Desarrollo | `infra/local/cms/compose.yaml` | locales de desarrollo | programar |
| QA desechable | `infra/local/cms/clean-install.ps1` | solo en el proceso; se pierden al terminar | verificar una instalación vacía |
| Aceptación humana persistente | `infra/local/cms/acceptance.ps1` | custodia local (abajo) | revisión funcional del responsable técnico |

## Custodia de secretos (modo 3)

`%LOCALAPPDATA%\Illapa\acceptance\<proyecto>\` contiene cada secreto en un archivo `*.dpapi` (Windows DPAPI, ligado al usuario de Windows) con una ACL que solo concede acceso a ese usuario. Nunca están en Git, en argumentos de procesos ni en los registros. Cada comando carga los secretos en el entorno del proceso, ejecuta Compose y los borra. `admin-credentials.txt` (mismo ACL) es el único lugar donde se lee la contraseña inicial del administrador; el script no la imprime. Las claves de atestación y los roles `illapa_owner`/`illapa_app` persisten con la base: la clave es estable.

Se mantiene: PostgreSQL sin puerto publicado, CMS solo en `127.0.0.1`, volúmenes con nombre, `PUBLIC_READ_SITE_IDS` vacío, sin correo, rol propietario separado del de ejecución, imagen construida desde el SHA exacto (`org.opencontainers.image.revision`; `init` se niega con un árbol sucio). No usa gestores de secretos externos.

## Comandos (PowerShell de Windows, desde `infra/local/cms`)

```powershell
# Primera vez (árbol limpio en el SHA publicado)
.\acceptance.ps1 -Action init -Project illapa-clean-<nombre> -Database illapa_clean_<12+alfanum> -HostPort 55730 -AdminEmail <correo>
# Después, desde cualquier sesión nueva:
.\acceptance.ps1 -Action up|stop|status|recreate-cms|backup|restore-check -Project illapa-clean-<nombre>
# Instalación anterior sin custodia (copia sus secretos desde sus contenedores en marcha)
.\acceptance.ps1 -Action adopt -Project <proyecto> -Database <base> -HostPort <puerto>
```

`backup` guarda el volcado de PostgreSQL y un archivo del volumen de medios (montado en solo lectura), con un manifiesto de hashes y recuentos. `upgrade` construye la imagen desde el SHA exacto de la copia de trabajo (que debe estar limpia), hace antes un `backup` y recrea solo el contenedor CMS: base, volúmenes, secretos y usuarios no se tocan. `restore-check` solo acepta respaldos de la carpeta de custodia, verifica los hashes, restaura con `pg_restore --exit-on-error` en un PostgreSQL desechable aparte (sin red, sin contraseña por argumentos), comprueba que los recuentos coincidan con el manifiesto y lista el archivo de medios; no toca la instancia. Antes de cualquier comando, el script exige un contexto Docker local (canalización con nombre) para que los secretos no lleguen a un demonio remoto, y `up`/`recreate-cms` se niegan a arrancar si la imagen local no es la registrada para la instancia. `cleanup` no existe: borrar una instancia de aceptación es una decisión humana explícita.

## Alcance de lo comprobado

Reinicio de contenedores, recreación del contenedor CMS, arranque desde una sesión nueva de PowerShell sin variables heredadas y persistencia de datos. No se ha ejecutado un reinicio completo de Windows.
