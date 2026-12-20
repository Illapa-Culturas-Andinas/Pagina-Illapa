# Almacén de respaldos

Un almacén compatible con S3 fuera del servidor; el previsto es Backblaze B2. Guarda una copia cifrada de cada respaldo.

## Cómo funciona

El contenedor `backup` cifra cada archivo con una clave pública (`age`) y lo sube con `rclone` (`infrastructure/backup/backup.sh`). La clave privada no está en el servidor. La configuración paso a paso, el simulacro y la restauración están en [Operación](../OPERACION.md#respaldos-y-recuperación).

## Qué datos salen

Las dos bases de datos (contenido, cuentas del panel, consultas y reclamaciones) y las imágenes subidas, **siempre cifradas antes de salir**. El proveedor no puede leerlas.

## Configuración

`BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` y `BACKUP_AGE_RECIPIENT`. La clave de acceso debe limitarse a ese depósito y no poder borrar.

## Si falla

El respaldo local se hace igual; el contenedor `backup` pasa a `unhealthy` si no hay un respaldo completo (local y externo) en el doble del intervalo.

## Sin verificar

Solo se ha probado contra un almacén S3 simulado. Falta la prueba con una cuenta real de Backblaze B2.
