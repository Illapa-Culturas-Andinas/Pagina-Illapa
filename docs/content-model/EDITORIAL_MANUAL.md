# Manual editorial del CMS

Guía para el personal editorial. No requiere conocimientos técnicos.

## 1. Entrar y elegir el sitio activo

En la cabecera, junto a su perfil, el selector **Sitio activo** muestra los sitios en los que tiene una membresía vigente. Al entrar por primera vez se selecciona el primero disponible.

- Todo lo que vea y cree (categorías, páginas, medios, ajustes) pertenece al sitio activo.
- El idioma del contenido que indica la cabecera sigue al sitio activo.
- Si tiene cambios sin guardar, el sistema le pedirá confirmación antes de cambiar de sitio; si no confirma, permanece en el sitio actual con sus cambios.

## 2. Módulos

- **Usuarios** (solo administración): personas con acceso al panel.
- **Categorías**: jerarquía de categorías y etiquetas del sitio activo.
- **Páginas**: el contenido publicable del sitio activo.
- **Configuración**: ajustes del sitio, biblioteca de medios, contenido heredado y, para administración, sitios, membresías, políticas editoriales y datos estructurados.

## 3. Crear una categoría o subcategoría

1. Abra **Categorías**.
2. Escriba el **título** y, si lo desea, el **slug** (la parte de la dirección web; si lo deja vacío se genera a partir del título).
3. Para una subcategoría, abra **SEO y relaciones** y elija la **categoría superior**. Se admiten como máximo cuatro niveles.
4. Pulse **Guardar borrador** y, en **Publicación**, **Enviar a revisión**. Otra persona la aprueba y otra la publica.

Una categoría con páginas publicadas no admite cambios de slug ni de categoría superior: el sistema lo rechaza porque cambiaría direcciones ya publicadas. Las categorías no se eliminan desde el panel.

## 4. Crear una página

1. Abra **Páginas**. El formulario empieza como un borrador nuevo del sitio activo.
2. Complete **Título**, **Resumen**, **Contenido** (introducción), **Slug** y **Categoría principal**.
3. La **ruta** se calcula sola a partir de la categoría principal y del slug, y se muestra al guardar. No se escribe a mano.
4. En **SEO y relaciones** complete el título y la descripción para buscadores y la intención de indexación.

## 5. Componentes

En **Contenido**, los botones **Añadir …** incorporan componentes: Encabezado, Texto enriquecido, Preguntas frecuentes, Imagen, Vídeo, Galería, Lista, Enlaces, Itinerario, Tabla, Llamada a la acción, Contenido relacionado y Portada.

- **Subir** y **Bajar** cambian el orden; **Quitar** elimina el componente.
- Vídeo: pegue la dirección de YouTube o Vimeo y escriba un título descriptivo.
- Enlaces externos: solo direcciones seguras `https://` de sitios públicos. Para enlazar una página propia, elija «Página de este sitio» y la página.
- Tabla: cada fila necesita una celda por columna.
- El título de la página es el encabezado principal; los encabezados de componentes empiezan en el nivel H2.

## 6. Guardar, revisar y publicar

1. **Guardar borrador**: el indicador «Cambios sin guardar» desaparece al guardar. Si el guardado falla (por ejemplo, por la red), sus cambios permanecen en el formulario y puede reintentar.
2. **Enviar a revisión** (pestaña Publicación).
3. **Aprobar versión**: la realiza una persona con rol de revisión distinta de quien escribió la versión.
4. **Publicar versión aprobada**: la realiza una persona con rol de publicación. Las categorías de la ruta deben estar publicadas.

## 7. Situaciones especiales

- **El sitio activo cambió en otra pestaña**: al guardar o cambiar de estado, el sistema lo detecta, no guarda nada y conserva su borrador. Vuelva a seleccionar en la cabecera el sitio de ese formulario.
- **La ruta ya no coincide con la categoría**: guarde de nuevo la página antes de enviarla; si ya estaba aprobada, devuélvala a borrador.
- **«La ruta pertenece a una categoría»** o **«ya pertenece a un contenido»**: cambie el slug de la página.
