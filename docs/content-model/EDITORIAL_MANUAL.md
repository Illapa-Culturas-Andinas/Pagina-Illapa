# Manual editorial del CMS

Guía para el personal editorial. No requiere conocimientos técnicos.

## 1. Entrar y elegir el sitio activo

En la cabecera, junto a su perfil, **Sitio activo** muestra los sitios donde tiene autoridad vigente. El administrador global accede a todos sin membresías editoriales. En navegadores con coordinación entre pestañas se selecciona el primero disponible al entrar sin preferencia; en los demás, elija uno explícitamente. La preferencia se guarda en una cookie del navegador, no en su cuenta.

- Todo lo que vea y cree (categorías, páginas, medios, ajustes) pertenece al sitio activo.
- El idioma del contenido que indica la cabecera sigue al sitio activo.
- Si tiene cambios sin guardar, el sistema le pedirá confirmación antes de cambiar de sitio; si no confirma, permanece en el sitio actual con sus cambios.

## 2. Módulos

- **Usuarios** (solo administración): personas con acceso al panel.
- **Categorías**: jerarquía de categorías y etiquetas del sitio activo.
- **Páginas**: el contenido publicable del sitio activo.
- **Plantillas**: estructura compartida, orden e historial de componentes, con permisos globales de gestión, revisión y publicación.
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
4. Elija el **perfil** y complete sus datos especializados o los campos declarativos admitidos. Elija una plantilla publicada o mantenga la página libre; perfil, categoría y plantilla tienen responsabilidades distintas.
5. En **SEO y relaciones** complete el título y la descripción para buscadores y la intención de indexación.

## 5. Componentes

En **Contenido**, los botones **Añadir …** incorporan componentes: Encabezado, Texto enriquecido, Preguntas frecuentes, Imagen, Vídeo, Galería, Lista, Enlaces, Itinerario, Tabla, Llamada a la acción, Contenido relacionado y Portada.

- **Subir** y **Bajar** cambian el orden; **Quitar** elimina el componente.
- Vídeo: pegue la dirección de YouTube o Vimeo y escriba un título descriptivo.
- Enlaces externos: solo direcciones seguras `https://` de sitios públicos. Para enlazar una página propia, elija «Página de este sitio» y la página.
- Tabla: cada fila necesita una celda por columna.
- Portada está disponible para portada o aterrizaje de categoría; Itinerario para Tour, Experiencia o Genérico. El catálogo se ajusta al perfil de la página.
- Imagen permite la biblioteca del sitio o una URL externa autorizada. Para la segunda complete URL HTTPS, texto alternativo, licencia y crédito. El dominio exacto debe estar autorizado en los ajustes publicados del mismo sitio.
- El título de la página es el encabezado principal; los encabezados de componentes empiezan en el nivel H2.

## 6. Guardar, revisar y publicar

1. **Guardar borrador**: el indicador «Cambios sin guardar» desaparece al guardar. Si el guardado falla (por ejemplo, por la red), sus cambios permanecen en el formulario y puede reintentar.
2. **Enviar a revisión** (pestaña Publicación).
3. **Aprobar versión**: la realiza una persona con rol de revisión distinta de quien escribió la versión.
4. **Publicar versión aprobada**: la realiza una persona con rol de publicación. Las categorías de la ruta deben estar publicadas.

Si su autoridad y la política lo permiten, **Publicar directamente** publica el borrador guardado y registra ese modo. No crea aprobaciones ficticias. Roles y membresías pueden cambiarse desde Usuarios; los permisos se revalidan en cada operación.

## Plantillas y datos independientes

Una plantilla define estructura, no los textos o medios de otras páginas. Sus cambios publicados se propagan a las páginas vinculadas, conservando contenido y visibilidad individuales. Los componentes nuevos llegan ocultos. La promoción de un componente local incorpora su estructura y conserva su instancia en la página de origen, sin copiar contenido privado a otros sitios.

Antes de publicar una plantilla revise su impacto. Una restauración con dependencias no disponibles se bloquea y conserva la publicación anterior; corrija la página afectada y vuelva a evaluar. Ocultar o retirar componentes conserva sus datos para una restauración compatible.

## 7. Situaciones especiales

- **El sitio activo cambió en otra pestaña**: el sistema conserva su formulario y bloquea las escrituras contra el sitio anterior. Copie los cambios que necesite antes de pulsar **Actualizar contexto**; si cancela la confirmación, el formulario permanece intacto.
- **La ruta ya no coincide con la categoría**: guarde de nuevo la página antes de enviarla; si ya estaba aprobada, devuélvala a borrador.
- **«La ruta pertenece a una categoría»** o **«ya pertenece a un contenido»**: cambie el slug de la página.

## 8. Configuración independiente de cada sitio

En **Configuración**, abra los ajustes del sitio activo. Puede editar nombre y lema, logotipo, favicon, contenido de cabecera y pie, menús y submenús, datos de contacto, WhatsApp, redes y SEO. Los enlaces de navegación pueden apuntar a páginas o categorías del sitio, o a direcciones externas HTTPS admitidas. Estos datos se guardan y publican con su propio historial y política editorial; un borrador no cambia el sitio público ni los otros idiomas.

En **Dominios de imágenes externas** indique un dominio público exacto por línea, sin protocolo ni comodines. Antes de retirar uno, cambie o retire sus imágenes de las páginas publicadas. Publicar la retirada revoca inmediatamente el permiso: las páginas que aún lo usan y sus listados dejan de estar disponibles hasta corregirlas o publicar de nuevo una autorización. La restauración de una plantilla tampoco puede reactivar esas imágenes mientras el dominio no esté autorizado.
