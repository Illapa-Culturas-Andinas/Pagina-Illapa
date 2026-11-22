# Medios por sitio

En **Medios editoriales** seleccione un sitio y cargue un JPEG, PNG, WebP, AVIF o PDF de hasta 12 MiB. Escriba título y descripción alternativa en el idioma principal del sitio, titular, licencia y evidencia del permiso. Verifique que el permiso cubra el uso previsto. La aplicación conserva esa declaración. La verificación legal corresponde al equipo editorial.

Cada carga crea una revisión independiente con ID y UUID estables. Para corregir metadatos o sustituir bytes, cargue una revisión y actualice las relaciones del contenido que deba usarla. El editor envía el borrador, un revisor distinto examina la previsualización y la licencia y aprueba o devuelve, y un publicador publica en un sitio activo. La retirada del rol del revisor impide publicar con esa aprobación. Los sitios archivados congelan las transiciones.

En cada uno de los cinco tipos editoriales, añada un elemento a Medios y seleccione un activo publicado del sitio. Use galería o imagen social para imágenes y documento descargable para PDF. La relación por ID en la versión nativa fija la revisión inmutable. Un documento legado con referencias de texto requiere seleccionar el medio antes de aprobar una nueva publicación. Los registros Media heredados carecen de propietario autorizado y quedan en cuarentena. Conserve archivos y evidencia histórica antes de reclasificarlos mediante cargas nuevas.

## Contrato de entrega propuesto para TER-13

Royer puede consumir la proyección interna `publishedMediaURLs` con el sitio, el actor y el ID tomado del snapshot aprobado. Devuelve rutas relativas `card` y `hero` para imágenes o `document` para PDF. La ruta comprueba de nuevo la sesión, membresía actual, estado publicado, revisión y sitio activo en GET y HEAD. La previsualización del panel requiere rol editorial y permite revisar borradores de un sitio vigente. Esta entrega es privada.

Las imágenes se decodifican con un límite de 32 megapíxeles y se vuelven a codificar en WebP sin metadatos. Los PDF se comprueban por cabecera y terminador y se descargan como adjuntos. El control de formato no analiza malware dentro de un PDF. Los nombres del cliente se descartan. Los hashes de almacenamiento, bytes originales de imagen, evidencia y datos personales quedan fuera de la proyección.

## Almacenamiento y recuperación local

En Docker Compose aplique los archivos en orden desde la raíz y conserve el mismo nombre de proyecto y env del stack. La segunda configuración monta un volumen privado separado del árbol servido por Next.

```sh
docker compose --env-file infra/local/cms/.env -f infra/local/cms/compose.yaml -f infrastructure/docker/compose.media.yaml config --quiet
docker compose --env-file infra/local/cms/.env -f infra/local/cms/compose.yaml -f infrastructure/docker/compose.media.yaml up -d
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

Compare el SHA-256 de cada archivo referenciado con su nombre y los hashes de `media.manifest` en el clon. Verifique GET y HEAD para una variante publicada, la denegación de otro sitio y la autoría de `media_events`. Reanude escritores una vez capturados ambos respaldos. Un fallo después de escribir bytes y antes del commit puede dejar archivos huérfanos sin URL utilizable. Conserve los objetos mientras existan referencias o respaldos que los necesiten.

La implementación se contrastó con Payload 3.93.0 instalado y su [documentación versionada de uploads](https://github.com/payloadcms/payload/blob/v3.93.0/docs/upload/overview.mdx). La colección de metadatos usa una ruta de carga propia para evitar rutas nativas de archivos.
