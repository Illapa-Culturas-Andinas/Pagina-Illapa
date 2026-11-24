# Taxonomías privadas por sitio

En el Espacio editorial, seleccione el sitio y abra Categorías o Etiquetas. Cree o edite el título, el slug, la descripción, el orden editorial y el padre opcional. Los números de orden menores aparecen primero. El slug se propone a partir del título en el primer guardado si el campo queda vacío. El sistema normaliza acentos, mayúsculas y espacios y exige un slug único por sitio y taxonomía. El historial muestra los cambios con actor y versión. El slug publicado permanece reservado hasta que se publique el cambio.

La intención de indexación comienza en `noindex` y forma parte de la revisión editorial. Los términos son privados y la publicación en el CMS solo actualiza el registro editorial. La imagen es opcional y se selecciona de Medios editoriales. Debe ser una revisión disponible, aprobada y del mismo sitio. Para publicar el término, la imagen también debe estar publicada y disponible.

El padre pertenece a la misma taxonomía y sitio. Publique primero el padre y luego el hijo. Las relaciones de borrador y publicadas participan en la detección de ciclos y en el límite de 32 ancestros. Se protege el padre de un término que ya tiene referencias de entrada. Las operaciones nativas y editoriales deniegan eliminar términos. Orden, imagen e intención SEO se guardan en la versión y pasan por revisión independiente.

La migración agrega campos opcionales a los registros y a sus versiones, reservas de slug y datos de auditoría. Los términos anteriores a la migración adquieren slug y valores editoriales al editarse por primera vez. La reversión elimina los nuevos campos y la evidencia de slug, y requiere una base desechable identificada y marcada.
