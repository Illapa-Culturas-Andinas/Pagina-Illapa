# Manual editorial del CMS

Guía para el personal editorial. No requiere conocimientos técnicos.

## 1. Entrar y elegir el sitio activo

En la cabecera, junto a su perfil, **Sitio activo** muestra los sitios donde tiene autoridad vigente. El administrador global accede a todos sin membresías editoriales. En navegadores con coordinación entre pestañas se selecciona el primero disponible al entrar sin preferencia; en los demás, elija uno explícitamente. La preferencia se guarda en una cookie del navegador, no en su cuenta.

- Todo lo que vea y cree (categorías, páginas, medios, ajustes) pertenece al sitio activo.
- El idioma del contenido que indica la cabecera sigue al sitio activo.
- Si tiene cambios sin guardar, el sistema le pedirá confirmación antes de cambiar de sitio; si no confirma, permanece en el sitio actual con sus cambios.

## 2. Módulos

El menú lateral agrupa las funciones en módulos. Pulse el nombre de un módulo (o use Intro o Espacio) para desplegar o contraer sus apartados; el apartado abierto queda resaltado. Solo aparecen los módulos y apartados que su cuenta puede usar; el servidor vuelve a comprobar cada operación.

- **Usuarios** (administración): todos los usuarios, roles y permisos, accesos por sitio, permisos globales, consulta de permisos y auditoría de accesos.
- **Categorías**: todas las categorías, crear categoría y etiquetas del sitio activo.
- **Páginas**: todas las páginas, crear página, borradores, en revisión y publicadas del sitio activo.
- **Plantillas**: biblioteca global de plantillas, creación, creación desde una página y revisión y publicación, con permisos globales.
- **Componentes**: catálogo global de componentes, versiones y compatibilidad y uso. Los tipos de componente se definen en el código y no se modifican desde el panel.
- **Configuración**: sitios y mercados, identidad, menús, encabezado y pie, contacto y redes y SEO del sitio activo, biblioteca de medios, políticas editoriales y delegaciones, tipos y campos personalizados y, como acceso técnico, contenido heredado.

Sobre el contenido, la cabecera muestra la ruta de la pantalla (por ejemplo, *Inicio / Páginas / Borradores / Título*) y, cuando corresponde, el botón **Volver**, que lleva al listado del que forma parte la pantalla aunque haya llegado por un enlace directo. La dirección del navegador identifica el apartado y el registro abiertos: puede recargar, guardar la dirección o usar atrás y adelante. Si hay cambios sin guardar, el sistema le pide una decisión antes de salir del formulario.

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

Si su autoridad y la política lo permiten, **Publicar directamente** publica el borrador guardado y registra ese modo. No crea aprobaciones ficticias. Para el rol Editor hacen falta dos cosas, que activa un administrador siguiendo [este procedimiento](../runbooks/EDITOR_DIRECT_PUBLICATION.md): la capacidad «Publicar páginas directamente» en el rol y una política de Páginas del sitio que permita la publicación directa. Si falta alguna, el botón no aparece.

En **Historial y dependencias → Decisiones editoriales** cada decisión muestra la fecha, la acción (para una publicación, su modo: «Publicación directa» o «Publicación revisada»), el correo de quien la tomó y la versión. Si esa cuenta ya no existe se muestra su identificador (`usuario #…`). Roles y membresías pueden cambiarse desde Usuarios; los permisos se revalidan en cada operación.

## Plantillas y datos independientes

Una plantilla define estructura, no los textos o medios de otras páginas. Sus cambios publicados se propagan a las páginas vinculadas, conservando contenido y visibilidad individuales. Los componentes nuevos llegan ocultos. La promoción de un componente local incorpora su estructura y conserva su instancia en la página de origen, sin copiar contenido privado a otros sitios.

Antes de publicar una plantilla revise su impacto. Una restauración con dependencias no disponibles se bloquea y conserva la publicación anterior; corrija la página afectada y vuelva a evaluar. Ocultar o retirar componentes conserva sus datos para una restauración compatible.

## 7. Situaciones especiales

- **El sitio activo cambió en otra pestaña**: el sistema conserva su formulario y bloquea las escrituras contra el sitio anterior. Copie los cambios que necesite antes de pulsar **Actualizar contexto**; si cancela la confirmación, el formulario permanece intacto.
- **La ruta ya no coincide con la categoría**: guarde de nuevo la página antes de enviarla; si ya estaba aprobada, devuélvala a borrador.
- **«La ruta pertenece a una categoría»** o **«ya pertenece a un contenido»**: cambie el slug de la página.

## 8. Configuración independiente de cada sitio

En **Configuración**, abra el apartado que necesita y elija el **Documento** del sitio activo. Entrar en un apartado no crea datos automáticamente; para iniciar los ajustes elija **Nuevo borrador** y complete el nombre de marca en **Identidad del sitio**.

- **Identidad del sitio**: nombre, lema, logotipo, favicon, tono de marca y dominios de imágenes externas.
- **Menús y navegación**: navegación principal y del pie, incluidos submenús. Sus destinos pueden ser páginas o categorías publicadas del sitio, o direcciones externas HTTPS admitidas.
- **Encabezado y pie**: contenido de la cabecera y columnas de enlaces del pie.
- **Contacto y redes**: contacto, correo, teléfono, WhatsApp, dirección y perfiles sociales.
- **SEO**: título, descripción e intención de indexación; no activa indexación pública.

Los botones de sección del formulario conservan todos los cambios del borrador y actualizan la dirección. **Guardar borrador** guarda el documento completo, incluidos los campos de las otras secciones. Puede recargar la dirección guardada o usar atrás y adelante; las salidas con cambios pendientes están protegidas. El selector de cabecera cambia el sitio y vuelve a cargar solo su configuración autorizada. Los datos del sitio anterior no se copian al nuevo.

En Identidad, Menús y Encabezado y pie, **Buscar contenidos relacionados** amplía las opciones de medios y destinos por título sin perder los cambios del formulario; solo devuelve opciones autorizadas del sitio activo.

**Publicación** e **Historial y dependencias** mantienen accesibles las decisiones y versiones del mismo documento. Los ajustes se guardan y publican con su propia política editorial; un borrador no cambia el sitio público ni los otros mercados. Medios, políticas, delegaciones, definiciones, registros y exposiciones declarativas conservan sus accesos y permisos desde Configuración.

En **Dominios de imágenes externas** indique un dominio público exacto por línea, sin protocolo ni comodines. Antes de retirar uno, cambie o retire sus imágenes de las páginas publicadas. Publicar la retirada revoca inmediatamente el permiso: las páginas que aún lo usan y sus listados dejan de estar disponibles hasta corregirlas o publicar de nuevo una autorización. La restauración de una plantilla tampoco puede reactivar esas imágenes mientras el dominio no esté autorizado.
