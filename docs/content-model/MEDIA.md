# Medios por sitio

En **Medios editoriales** seleccione un sitio y cargue un JPEG, PNG, WebP, AVIF o PDF de hasta 12 MiB. Escriba título y descripción alternativa en el idioma principal del sitio; puede añadir pares completos de título y alt en los otros idiomas `en`, `es` y `pt`. Titular, licencia y evidencia del permiso son comunes a la revisión. Verifique que el permiso cubra el uso previsto. La URL de procedencia HTTP(S) es opcional. Para material propio o recibido sin URL, indique en la evidencia la referencia al contrato, expediente o autorización conservada por el equipo para que el revisor pueda comprobarla. La verificación legal corresponde al equipo editorial.

Cada carga crea una revisión independiente con ID y UUID estables. Tras una devolución, seleccione **Corregir con una nueva revisión**, revise los metadatos precargados. Adjunte otro archivo solo si necesita sustituir el binario; una corrección de metadatos conserva los hashes anteriores. El CMS registra el UUID de la revisión anterior y eventos de corrección y sustitución, cierra la devuelta y crea un borrador con otro ID y UUID. El editor debe seleccionar la revisión nueva en cada contenido que la vaya a usar. El editor envía el borrador, un revisor distinto examina la previsualización y la licencia y aprueba o devuelve, y un publicador publica en un sitio activo. La retirada del rol del revisor impide publicar con esa aprobación. El archivo de un sitio impide nuevas cargas, correcciones, revisiones y publicaciones.

En cada uno de los cinco tipos editoriales, añada un elemento a Medios y seleccione un activo del mismo sitio en borrador, revisión, aprobado o publicado. Enviar, aprobar y publicar el contenido exigen que cada medio de esa versión esté publicado y vigente. Use galería o imagen social para imágenes y documento descargable para PDF. La relación por ID en la versión nativa fija la revisión inmutable. Un documento legado con referencias de texto requiere seleccionar el medio antes de aprobar una nueva publicación. Los registros Media heredados carecen de propietario autorizado y quedan en cuarentena. Conserve archivos y evidencia histórica antes de reclasificarlos mediante cargas nuevas.

Un publicador del sitio puede retirar una revisión publicada indicando el motivo. La retirada registra actor y fecha en evidencia inmutable y en el historial de eventos. El panel conserva los metadatos históricos y muestra motivo, actor y fecha, incluso si el sitio se ha archivado. Las relaciones históricas conservan el ID original. GET, HEAD y la vista previa deniegan las autorizaciones posteriores al commit. Una descarga ya autorizada puede terminar. Para volver a usar el material se requiere una nueva carga con evidencia vigente, aprobación independiente y sustitución explícita de las referencias.

## Entrega privada y publica de imagen

La proyección interna `publishedMediaURLs` con el sitio, el actor y el ID tomado del snapshot aprobado devuelve rutas `/assets` autenticadas. La ruta comprueba de nuevo la sesión, membresía actual, estado publicado, revisión y sitio activo en GET y HEAD. La previsualización del panel muestra el archivo del medio, no una página; requiere rol editorial y permite revisar borradores de un sitio vigente. Esta entrega es privada.

Para Pages con `governed-image`, el DTO publico entrega URLs relativas `original`, `card` y `hero` de `/public/v1/image`. GET y HEAD vuelven a verificar el uso en la version aprobada de una ruta publicada, sitio activo permitido, licencia y evidencia, revision Media publicada y ausencia de retirada. Las variantes WebP se leen desde almacenamiento privado con verificacion SHA-256. La URL no es una capacidad permanente: despues de una retirada confirmada responde 404. Todas las respuestas usan `no-store` y `noindex`. Royer no debe servir estas URLs mediante una cache del optimizador Next ni CDN sin invalidacion coordinada. No hay entrega publica de PDF.

Las imágenes se decodifican con un límite de 32 megapíxeles y se vuelven a codificar en WebP sin metadatos, incluido el original entregable a resolución completa. Los bytes de imagen recibidos no se sirven. Los PDF se comprueban por cabecera y terminador, se rechazan diccionarios de acciones y contenido embebido conocidos y se descargan como adjuntos. Esta comprobación conservadora no analiza malware ni sustituye un escáner o parser completo; una entrega pública de PDF requiere ese control adicional en TER-13. Los nombres del cliente se descartan. Los hashes de almacenamiento, bytes originales recibidos, evidencia y datos personales quedan fuera de la proyección.

## Almacenamiento y recuperación local

El Compose local monta `governed_media` en `/var/lib/illapa/media`, fuera del árbol servido por Next. El volumen anterior `cms_media` no se borra automáticamente: inventaríe y respalde sus archivos antes de cualquier reclasificación.

```sh
docker compose --env-file infra/local/cms/.env -f infra/local/cms/compose.yaml config --quiet
docker compose --env-file infra/local/cms/.env -f infra/local/cms/compose.yaml up -d
```

Fuera de Docker configure `ILLAPA_MEDIA_DIR` con la ruta absoluta de una carpeta persistente privada. Por defecto se usa `.illapa/media` bajo el directorio del usuario del proceso. Incluya esa carpeta en las copias de seguridad. Antes de migrar, inventaríe filas Media, archivos del directorio legado y referencias editoriales en un clon. La migración añade columnas y claves foráneas y conserva los valores anteriores. El down exige la atestación desechable del runbook PostgreSQL y elimina la nueva evidencia. Conserva la etiqueta de enum aditiva «document» hasta revertir la migración que creó el enum.

Para una copia consistente detenga los escritores CMS y jobs. Obtenga el dump PostgreSQL y archive el volumen de medios al mismo punto. Ejemplo para un proyecto local con volúmenes identificados mediante `docker volume ls`, ejecutado desde una carpeta privada de backup con los nombres de volumen en las variables de shell.

```sh
docker run --rm -v "$MEDIA_VOLUME:/media:ro" -v "$PWD:/backup" postgres:17-alpine tar czf /backup/media.tar.gz -C /media .
```

Restaure el dump a otra base según el [runbook PostgreSQL](../runbooks/POSTGRESQL.md). Cree un volumen vacío exclusivo para ese clon. Extraiga el archivo y configure únicamente el CMS del clon para montarlo.

```sh
docker volume create "$CLONE_VOLUME"
docker run --rm -v "$CLONE_VOLUME:/restore" -v "$PWD:/backup:ro" postgres:17-alpine tar xzf /backup/media.tar.gz -C /restore
```

Compare el SHA-256 de cada archivo referenciado con su nombre y los hashes de `media.manifest` en el clon. Verifique GET y HEAD para una variante publicada, la denegación de otro sitio y la autoría de `media_events`. Reanude escritores una vez capturados ambos respaldos. Un fallo después de escribir bytes y antes del commit puede dejar archivos huérfanos sin URL utilizable. Siga el procedimiento de reconciliación en el runbook PostgreSQL. Las revisiones históricas y retiradas también protegen sus hashes.

### Prueba automatizada de recuperación

La CI del PR TER-11, en su job `content-integration`, archiva los binarios de la suite desechable, restaura el archivo dentro de un **volumen Docker nuevo**, restaura PostgreSQL en una base distinta, comprueba que **todos los hashes de todos los manifiestos** coincidan con los bytes recuperados y arranca el CMS contra la base y archivos recuperados. Verifica sesión, GET/HEAD del WebP publicado, 404 anónimo, 404 de otro sitio y 404 de medios retirados. El script `.github/scripts/media-volume-recovery.sh` falla si falta un archivo o no existe un medio publicado/retirado en el fixture. Ninguna prueba utiliza datos de producción. Esto demuestra restauración del fixture en Linux CI; **no demuestra aún un ensayo operativo de Docker Desktop en Windows ni staging**, reservados para TER-36/TER-33.

La implementación se contrastó con Payload 3.93.0 instalado y su [documentación versionada de uploads](https://github.com/payloadcms/payload/blob/v3.93.0/docs/upload/overview.mdx). La colección de metadatos usa una ruta de carga propia para evitar rutas nativas de archivos.
