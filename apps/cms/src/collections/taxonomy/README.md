# Taxonomías privadas por sitio

> Estado del candidato: el preflight clasifica pendientes por sitio activo, en preparacion y archivado; los archivados permanecen en solo lectura sin reactivacion automatica. Solo pendientes activos e inconsistencias de integridad bloquean el gate. Una revision historica sin slug necesita edicion autorizada y nueva aprobacion independiente antes de publicar.

En el Espacio editorial, seleccione el sitio y abra Categorías o Etiquetas. Cree o edite el título, el slug, la descripción, el orden editorial y el padre opcional. Los números de orden menores aparecen primero. El slug se propone a partir del título en el primer guardado si el campo queda vacío. El sistema normaliza acentos, mayúsculas y espacios y exige un slug único por sitio y taxonomía. El historial muestra los cambios con actor y versión. El slug publicado permanece reservado hasta que se publique el cambio.

La intención de indexación comienza en `noindex` y forma parte de la revisión editorial. Los términos son privados y la publicación en el CMS solo actualiza el registro editorial. La imagen es opcional y se selecciona de Medios editoriales. Debe ser una revisión disponible, aprobada y del mismo sitio. Para publicar el término, la imagen también debe estar publicada y disponible.

El padre pertenece a la misma taxonomía y sitio. Publique primero el padre y luego el hijo. Las relaciones de borrador y publicadas participan en la detección de ciclos y en el límite de 32 ancestros. Se protege el padre de un término que ya tiene referencias de entrada. Las operaciones nativas y editoriales deniegan eliminar términos. Orden, imagen e intención SEO se guardan en la versión y pasan por revisión independiente.

La migración agrega campos opcionales a los registros y a sus versiones, reservas de slug y datos de auditoría. Los términos anteriores a la migración adquieren slug y valores editoriales al editarse por primera vez. La reversión elimina los nuevos campos y la evidencia de slug, y requiere una base desechable identificada y marcada.

## Adopción de términos históricos

Después de aplicar la migración a una copia restaurada, ejecute `pnpm --filter @illapa/cms taxonomy:adoption:preflight` con `DATABASE_URL` apuntando a esa copia. La consulta de solo lectura devuelve `missingSlugCount` por `siteId` y por `categories`/`tags`; escribe `TAXONOMY_ADOPTION_REQUIRED` y falla si hay términos publicados sin slug. El mismo gate puede ejecutarse contra la base de destino durante un despliegue autorizado. No modifica términos ni versiones.

Para resolver cada fila pendiente, un editor del sitio abre el término en el Espacio editorial, asigna un slug único y guarda el borrador. Un editor envía la revisión, un revisor distinto la aprueba y un publicador publica exactamente esa versión. Si el término conserva un slug publicado previo, su reserva permanece activa durante la edición y solo se libera al publicar el nuevo slug. Repita la consulta hasta obtener cero pendientes en ambos tipos de cada sitio. No actualice por SQL los documentos, versiones ni hashes aprobados.

El ensayo `test:taxonomy-migration` se ejecuta únicamente sobre la copia PostgreSQL marcada como desechable por `content-recovery.sh`: revierte y reaplica el esquema con términos publicados, comprueba la detección de slugs nulos y resuelve uno mediante el workflow completo sin alterar su hash histórico.
