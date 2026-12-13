# Incidente de persistencia Docker (09/12/2026) y evidencia de recuperación

Documento sanitizado: sin secretos, sin rutas de usuario, sin identificadores personales. Las horas son locales (UTC-5).

## 1. Postmortem

**Resumen.** Entre las 20:36:56 y las 20:38 se eliminaron por la API de Docker todos los contenedores, imágenes y volúmenes del motor local, incluidos los de las instancias de aceptación `illapa-clean-accept-20261208` (puerto 55720) e `illapa-clean-human-20261209` (55730), y los de varias instancias de QA. Al reanudarse el trabajo (≈20:45) el motor aparecía vacío.

**Cronología (evidencia: registros de Docker Desktop).**
- 13:20 y 20:34: el motor devuelve HTTP 500 en `/events` y `/containers/json` y los clientes se desconectan (caídas del motor).
- 20:35: el motor vuelve a arrancar.
- 20:36:56: un cliente Docker (`Docker-Client/29.8.0 (windows)`) emite `POST /containers/<id>/stop` sobre ≈50 contenedores en el mismo segundo y después `DELETE /containers/<id>?force=1`.
- 20:37:15: la interfaz de Docker Desktop (`[IPC] dockerRemoveImage`, `DockerDesktopUI`) borra las imágenes, entre ellas las de las instancias de aceptación y de QA.
- 20:37:19–20:38: `DELETE /volumes/<nombre|hash>?force=1` sobre 292 volúmenes anónimos y todos los volúmenes con nombre, entre ellos `illapa_clean_accept-20261208_*`, `illapa_clean_human-20261209_*`, `illapa_clean_opsqa-20261209_*` y los de la instancia de ensayo `rehearsal`.

**Causa inmediata.** Eliminación masiva y explícita (parada, borrado forzado de contenedores, imágenes y volúmenes). No es un fallo de almacenamiento, ni un volumen desconectado, ni una base equivocada: los volúmenes se pidieron borrar por nombre.

**Iniciador: no acreditado.** Los registros de Docker no identifican a la persona ni al proceso. Lo que sí se descarta con evidencia: `acceptance.ps1` (solo elimina recursos propios con etiquetas de propiedad y no emite `volume rm` sobre volúmenes de instancias) y las sesiones del agente de desarrollo (su transcripción no contiene llamadas entre las 20:20 y las 20:45). No se atribuye responsabilidad.

**Recursos afectados y copias disponibles.**

| Instancia | Contenido | Copias de seguridad | Resultado |
|---|---|---|---|
| `accept-20261208` (55720) | datos de aceptación anteriores | ninguna | **perdida** |
| `human-20261209` (55730) | solo el administrador | 1 dump + medios | reconstruible |
| `opsqa-20261209` (55740) | QA de operación | 4 dumps (+ medios) | restaurable |
| `rehearsal-20261209` (55750) | 1 sitio, 1 página, 2 ficheros de medios | 3 dumps + medios con hash | restaurable |

**Recuperación.** No existe un método soportado para recuperar volúmenes borrados de Docker; no se intentó extraer bloques del disco virtual (VHDX), que además fue reescrito por reconstrucciones posteriores. Se conservaron los registros originales; las copias y sus hashes SHA-256 completos son:

```
com.docker.backend.exe.log.20261209-205157.440  1048470  71418bdb96bf9628fb1c5bc3d8948774dbfd9b0094030b1b1c5d9d5dfe41efda
docker-desktop.exe.log                            239734  5077a1d9b391ce106071c082804ef3ae374a7439bbb657413abe5bbcf1c579ba  (= original)
electron-2026-12-09.log                           117152  66683ee8fcd24a0193d558e9f7577ad3fc9a62b3cdee535ae997678c05fbd56b
init.log.20261209-203715.384                     1048549  a18384d0eaecc8f09ce38893b9518a30c6c47004dccfba65f6866db2bbb7265d  (= original)
init.log.20261209-213723.857                     1048455  f023b1716ed86cab679c4e3430d42f30dd5742a8d48be7f95cd2dd63c78eb09f  (= original)
monitor.log.20261209-213237.985                  1048527  228da9f8da3976432e3ac3b455344b68daa92bbf29a4ab9dbbf4f906b43491fe
```

Limitación: tres originales no se pudieron comparar después (dos estaban en uso por Docker Desktop y uno fue rotado y desapareció); las copias son entonces la única evidencia. El inventario completo de los registros copiados está en la carpeta de incidente del usuario (`%LOCALAPPDATA%\Illapa\incident-55720-20261209`).

**Lecciones.** (1) Los volúmenes de Docker no son una copia de seguridad: la única copia de una instancia no puede vivir en el mismo motor. (2) La aceptación humana no debe depender de un motor que se cae por presión de memoria. (3) Las copias de seguridad solo cuentan si están fuera del equipo y se ha probado su restauración.

## 2. Propuesta de copia de seguridad independiente del motor Docker y del equipo (no implementada)

Sin comprar infraestructura ni transferir datos fuera sin autorización expresa.

1. **Qué se copia (por instancia):** el volcado de PostgreSQL (`pg_dump` en formato custom), el archivo de medios con hash por fichero, el manifiesto (SHA del código, migraciones, recuentos, hashes), todo ello producido por `acceptance.ps1 -Action backup` con el CMS detenido durante la copia, y además `identity.json` de la carpeta de custodia (que `backup` no genera: se copia aparte).
2. **Dónde:** además de la carpeta de custodia local, una segunda copia en un **disco o carpeta fuera del motor y del equipo** (disco externo cifrado o almacenamiento del responsable). La transferencia solo la inicia el responsable.
3. **Claves.** Los datos están ligados a `payload_secret`, `attestation_key_id` y `attestation_key`; sin ellas una restauración no abre los registros atestados. Hoy están protegidas con DPAPI y por tanto **solo se descifran en ese equipo y usuario de Windows**: una copia que contenga solo los `.dpapi` es inservible si el equipo se pierde. Propuesta: exportar esos tres valores **una vez**, cifrados con una frase de paso elegida por el responsable (por ejemplo `age` o una bóveda de contraseñas), guardarlos en un lugar distinto del de los volcados y **probar su restauración**. La frase de paso nunca se guarda junto a los datos ni en Git.
4. **Verificación:** `restore-check` (instancia desechable sin red, con hash de cada fichero de medios) tras cada copia, y `restore-instance` (recuperación funcional con login y lecturas) con periodicidad acordada.
5. **Retención y registro:** conservar la copia anterior hasta verificar la nueva; anotar fecha, SHA, hashes y resultado de la verificación.

## 3. Evidencia de restauración (QA, sanitizada y reproducible)

Versiones: imagen de la instancia QA construida con `3c8ac26` (`illapa-clean-qa-20261209-cms:3c8ac2634db1`); herramienta de restauración en `fb0ca9d`; código del CMS idéntico al de `17ecd21` (sin cambios funcionales).

Contenido de la instancia de origen: 3 usuarios (1 administrador y 2 usuarios restringidos), 2 sitios, 1 página, 2 medios subidos por el flujo real (`/api/editorial/media/upload`), 36 migraciones.

Resultados:
- `backup`: `USERS=3 SITES=2 EDITORIAL=1 MEDIA_FILES=2`.
- `restore-check` (sin red, volumen aislado): `RESTORE_CHECK=ok`, 36 migraciones, 2 medios restaurados y comparados con su hash.
- `restore-instance` a una instancia nueva (dos veces, la segunda con la herramienta de `fb0ca9d`): `FUNCTIONAL_RECOVERY=ok LOGIN=ok API_SITES=2 EDITORIAL=1 MEDIA_FILES=2`.
- Verificación por API sobre la instancia restaurada: login correcto; espacio editorial **idéntico** (hash del documento); bytes de los 2 medios servidos por `/assets/<revisión>/original?preview=1` con **SHA-256 iguales** a los de origen; el editor del sitio recibe 200, un usuario sin pertenencia 403 y el editor en otro sitio 403.
- Identidad: SHA, ID de imagen y etiqueta de revisión del contenedor restaurado coinciden con el registro de custodia; esquema vigente.
- Persistencia: `stop` y `up` de la instancia restaurada y repetición de las comprobaciones, sin diferencias.

Reproducción: crear la instancia con `acceptance.ps1 -Action init`, poblarla, ejecutar `backup`, `restore-check` y `restore-instance`, y repetir la verificación contra el puerto de la instancia restaurada. El guion de verificación es de QA y no se incluye en el repositorio.

**Riesgo residual del entorno local controlado (no aprobado para producción).** La comprobación de identidad del contenedor y el envío de la contraseña son dos operaciones distintas: si el contenedor desaparece y otro proceso del mismo equipo ocupa el puerto en esa ventana, ese proceso recibiría la contraseña. Se comprueba justo antes de enviarla para estrechar la ventana, pero no se elimina; igual que la carrera de reasignación de etiquetas de imagen. Aceptable solo en un equipo local de confianza, con credenciales de QA y aceptación.

## 4. Prueba intermitente `data-ready`

Registrada como **fallo intermitente no reproducido**. Se capturaron trazas (`retain-on-failure`) y muestreo de memoria durante 35 casos en base vacía y los 75 casos de la línea de comandos exacta del CI en la base de fixtures: 110 casos sin fallos, memoria libre mínima de 2,1 GB. Las fallas anteriores coincidieron con caídas del motor Docker y presión de memoria, pero la causa **no está demostrada** y no se atribuye a memoria ni a latencia. No se aumentaron timeouts ni se añadieron reintentos o esperas.
