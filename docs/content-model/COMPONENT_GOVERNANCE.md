# Gobierno de componentes e imágenes externas

Los componentes pertenecen a la revisión de cada página. Las plantillas comparten estructura y orden; nunca copian los datos de una página hacia otra. `resolveComposition` sigue siendo la regla central de composición. Los componentes nuevos de una plantilla llegan sin datos y no aparecen públicamente.

Cada instancia nueva almacena `schemaVersion: 1`. Una instancia histórica sin esa columna se interpreta como versión 1, aunque el catálogo evolucione. Una versión desconocida se rechaza en aplicación y PostgreSQL. La migración añade columnas nulas y no modifica revisiones ni huellas históricas; la normalización de huellas reconoce únicamente los valores neutros del esquema original.

El índice derivado `template_page_links.usage` conserva también `schemaVersion`, con la misma normalización histórica a 1 que `resolveComposition`. PostgreSQL lo reconstruye desde la versión nativa y exige igualdad al guardar. La migración de este índice verifica primero su representación anterior y actualiza solo ese índice bajo el rol propietario; conserva revisiones, aprobaciones, huellas, permisos y triggers. Los índices de búsqueda por plantilla/sitio no cambian: la versión pertenece a cada instancia del JSON, no a la clave del vínculo.

La aplicación y esta migración se actualizan juntas: el guard comprueba la representación exacta del índice. La función privilegiada conserva `search_path = pg_catalog, public, pg_temp`; una migración correctiva aplica también ese valor a instalaciones que recibieron la primera proyección. Antes de admitir otro tipo o versión, su migración debe acreditar nuevamente la paridad entre `instanceSchemaVersion`, la proyección SQL y la composición. El catálogo actual contiene trece tipos de slot y el bloque histórico `prose`; no se admiten tipos de bloque desconocidos.

Las restricciones del catálogo se aplican a la composición efectiva: Portada corresponde a portada o aterrizaje de categoría; Itinerario corresponde a Tour, Experiencia o Genérico. Un componente retenido u oculto conserva sus datos y puede retirarse sin cumplir las exigencias de publicación. Activarlo de nuevo requiere cumplirlas. Las publicaciones históricas anteriores al metadato de esquema conservan su lectura; una nueva activación global valida la regla actual y puede bloquearse por página afectada.

Las rutas editoriales heredadas de v1 conservan su contrato de bloques: tipos históricos Institucional, Hub comercial y Biblioteca con ruta explícita, sin slug/categoría principal y sin perfil especializado. Esta compatibilidad no se aplica a las páginas unificadas, cuya ruta deriva de sus categorías y slug.

La compatibilidad incluye clientes v1 que todavía crean esa forma explícita: conservarla evita romper su contrato. No concede permisos adicionales ni cambia el flujo principal del CMS, que crea páginas con slug y ruta derivada y aplica las restricciones de su perfil. La excepción depende de esa forma completa, no de una propiedad `profile` aportada por el llamante.

Para usar una imagen externa:

1. En ajustes del sitio, indicar dominios públicos exactos en **Dominios de imágenes externas**, uno por línea, y publicar esa revisión mediante la política de ajustes. Un borrador no concede dominios.
2. En el componente Imagen, seleccionar **URL externa autorizada** e indicar URL HTTPS, texto alternativo, licencia y crédito. La URL no admite IP, credenciales, puertos, dominios internos ni comodines. El servidor no descarga la imagen.
3. Guardar y publicar la página mediante sus permisos y política editorial. Los datos de derechos quedan vinculados a la versión exacta aprobada.

La biblioteca del sitio sigue siendo la otra fuente de imágenes. Cambiar de origen elimina los datos incompatibles en el formulario; el servidor rechaza solicitudes que intenten usar las dos fuentes a la vez.

La lectura v2 comprueba la configuración publicada vigente dentro de su misma transacción. Retirar un dominio impide servir una imagen obsoleta con ese dominio; una restauración global que lo reactivaría se bloquea antes de publicar y conserva la página actualmente disponible. El DTO externo tiene `source`, `url`, `alt`, `license` y `credit`; el cliente de integración muestra el crédito y utiliza `referrerPolicy="no-referrer"`. El contrato v1 no representa esta capacidad y devuelve 404 para esas páginas, igual que para otros componentes exclusivos de v2.

La reversión de esquema se permite solo en una base desechable identificada por OID y caducidad. Si hay políticas o imágenes externas versionadas, `down` rechaza perderlas y exige restaurar una copia de seguridad compatible. Nunca se ejecuta sobre aceptación ni producción.
