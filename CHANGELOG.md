# Registro de cambios

Cambios que nota quien usa la web, el panel o la API, del más reciente al más antiguo.
El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y las versiones,
[SemVer](https://semver.org/lang/es/). Aún no hay ninguna versión publicada.

## Sin publicar

### Añadido

- La ficha de una página revisa sus enlaces: avisa de los que no funcionan, propone a qué páginas enlazar y desde cuáles, y dice si otra repite su título, su descripción o su búsqueda principal. «Páginas por mejorar» filtra por lo mismo.
- La ficha enseña cómo se vería la página al compartirla en redes.
- Firmar es opcional: una página sin autor ya no sale como pendiente.
- «Resultados y SEO»: el panel enseña cómo va cada sitio en Google, en las respuestas con IA y en visitas, con datos de Search Console, Analytics, Clarity y PageSpeed, y el resumen en Inicio. También lee los informes de Screaming Frog y los compara con el anterior. Cada herramienta está apagada hasta que se conecta (`docs/integraciones/seo.md`).
- El panel enseña las direcciones que alguien pidió en la web y no existen, y las redirige desde la misma lista.
- Cada web tiene un `/llms.txt` con lo principal del sitio para los asistentes de IA. Cerrado hasta que se abra la indexación.
- La web puede cargar Google Tag Manager, Analytics y Clarity, que se ponen en la ficha de cada sitio. Solo si el visitante acepta las cookies de medición.
- El administrador elige el sitio cada vez que entra. El selector ya no tiene «Todos los sitios».
- SEO de una página en un clic: la IA propone la búsqueda principal, el título, la descripción, el resumen y preguntas frecuentes, y dice qué preguntar a guías y ventas. La persona corrige, elige y publica (`docs/MANUAL.md`).
- «Páginas por mejorar»: las páginas con títulos o descripciones de mal largo o sin preguntas frecuentes, para resolverlas de varias en varias.
- Cada página tiene una «Búsqueda principal», la vista previa de Google y «Lo que sabe el equipo», notas internas que la IA usa y que no se publican.
- Corregido: el asistente rechazaba las páginas largas al pedir una sugerencia.
- Categorías en árbol: cada una se abre y enseña sus subcategorías, con cuántas páginas tiene y un botón para añadir otra. En una página se elige primero la categoría y después su subcategoría, así que dos con el mismo nombre ya no se confunden.
- El panel se explica solo: Inicio dice qué va en cada sección, cada lista de páginas lleva su nombre, para qué sirve y su propio botón de crear, y cada bloque de una página dice qué es. La lista se filtra por categoría.
- Contenido en español ordenado: categorías con nombres cortos, páginas en la sección que les toca y dos tours que no salían en Tours. Las direcciones antiguas llevan a las nuevas.
- El menú tiene una sola entrada, «Páginas», y dentro se filtra por Tours, Destinos o Guías y artículos, también junto con una categoría.
- La ficha de una página dice qué le falta para Google y los asistentes de IA: largo del título y de la descripción, preguntas frecuentes.
- Una categoría puede tener un nombre corto para el menú y un título más completo para su página y para Google.
- Una página sin imagen propia se comparte en redes con la de su portada o la de su primera tarjeta.
- Un tour, un destino o un artículo nuevo nace ya en su categoría, y la ficha avisa de lo que falta antes de publicar.
- Corregido: el botón «Atrás» del navegador cambiaba la dirección pero no volvía a la lista. Los avisos de un campo mal rellenado salen en el idioma del panel.
- Los programadores del equipo crean sus propias claves de API en el panel y eligen qué pueden hacer. Se anulan solas cuando dejan su área (`docs/integraciones/api.md`).
- «Uso de la API»: el administrador ve qué hace cada clave y recibe avisos de lo que se sale de lo normal, como descargas grandes de leads o claves probadas al azar.
- La documentación de `/docs` trae un ejemplo completo en Node.js y otro en Python.
- Áreas de la empresa en el panel: las personas se reparten en grupos (Marketing, Ventas, Desarrollo y los que se creen) y cada jefe de área añade y gestiona a sus propios editores, solo en los sitios de su área (`docs/MANUAL.md`).
- Las imágenes se ajustan solas a cada plantilla: al subir una foto, el CMS hace un recorte por cada forma (portada, tarjeta, vertical y cuadrada), sin deformarla, y cada pantalla baja el suyo. El panel dice la medida ideal junto a cada campo, enseña cómo queda y avisa si la foto es pequeña. En portadas y llamadas a la acción se puede poner otra foto para el móvil.
- El nombre de la imagen en la URL de cada mercado está al principio de su ficha, con la dirección completa debajo.
- Corregido: «Editar imagen» fallaba con las imágenes que ya están en el servicio de imágenes.
- API para otros sistemas: un CRM, una agencia u otra plataforma lee los tours, las páginas y las categorías publicadas, recibe los leads de la web y envía los suyos. Cada empresa entra con su propia clave, creada en el panel («Claves de API») con sus permisos, mercados, caducidad y límite (`docs/integraciones/api.md`).
- Documentación para desarrolladores en `/docs`, en español, con cada endpoint, sus errores y un botón para probarlo.
- `GET /v1/leads` responde `401 invalid_key` a una clave incorrecta (antes, `403 forbidden` o `503 leads_off`) y dice qué empresa envió cada lead (`partner`). `CRM_API_KEY` sigue valiendo.
- Corregido: el panel no se abría al desarrollar en local, porque el navegador recibía código del servidor.
- Servicio de imágenes: lo que se sube en el CMS se guarda aparte, se redimensiona, se convierte a WebP (300 KB como mucho, sin guardar el JPG o PNG) y se muestra con una dirección, un texto y un título propios en cada mercado. Apagado mientras no se defina `IMAGES_PUBLIC_URL` (`docs/OPERACION.md`). La web ofrece cada imagen en varios anchos, y redimensionar con iLoveIMG es opcional (`docs/integraciones/iloveimg.md`). Su dominio puede atenderlo Cloudflare, sin tocar el servidor.
- Los correos que reciben los avisos de los formularios se configuran con el secreto `PRODUCTION_INQUIRY_NOTIFY_TO` de GitHub (`docs/integraciones/correo.md`).
- Corregido: en un alojamiento aparte, las webs no mostraban las imágenes con dirección de origen (`HOSTING_IMAGE_SOURCES`, `docs/OPERACION.md`).
- `correcciones.json` también cambia títulos para buscadores de páginas que ya están (`titles`), y al unir idiomas se corrigen los enlaces a listados y a direcciones `/en/` con redirección propia (`docs/MIGRACION.md`).
- El importador une las páginas que un mercado ya tenía con su versión traída en otros idiomas y cambia sus enlaces al sitio anterior (`WORDPRESS_LINK`, `docs/MIGRACION.md`).
- El flujo «Contenido de WordPress» carga en el CMS de producción los idiomas que falten, con respaldo previo y un informe antes de escribir (`docs/MIGRACION.md`).
- Los textos importados que enlazaban la versión de otro idioma llevan a la del propio, y una página oculta a los buscadores deja de declararse como traducción de otra (`hreflang`).
- El importador de WordPress aplica `correcciones.json`: títulos y descripciones que faltaban, enlaces rotos y coordenadas de los mapas (`docs/MIGRACION.md`).
- Las webs pueden vivir en un alojamiento con cPanel y Node.js, separadas del CMS y la API, aunque no admita SSH: el alojamiento baja cada versión del CMS, comprueba que responde y vuelve a la anterior si no (`docs/OPERACION.md`).
- Los datos para buscadores y asistentes de IA presentan los dominios de todos los mercados como la misma agencia, con su razón social y su RUC, y cada tour y artículo remite a ella.
- Un mercado puede publicarse en una carpeta de un dominio compartido (`/es/`), con su propia imagen de la web (`docs/OPERACION.md`).
- Importador del contenido de WordPress: copia lo publicado y crea cada página con su misma ruta, textos, imágenes, fechas, idiomas y datos para buscadores (`docs/MIGRACION.md`).
- El importador también trae las páginas hechas con el constructor visual: portadas, menú y pie, fichas de tour como componentes (precio, itinerario, incluidos, preguntas), listados, legales, proyectos y libro de reclamaciones. Los artículos y atractivos ofrecen tours relacionados.
- Una plantilla sin componentes deja que cada página componga los suyos.
- Indexación por mercado: `SITE_INDEXABLE_EN`, `SITE_INDEXABLE_ES` y `SITE_INDEXABLE_PT` abren los mercados de uno en uno; vacías, siguen a `SITE_INDEXABLE`.
- La carga en bloque de redirecciones guarda cada una con su destino final y no carga las que forman un bucle: indica sus líneas. Admite direcciones antiguas con acentos (`/atrações/`).
- Leads para el CRM: `GET /v1/leads` entrega cada consulta con su mercado y la página o el tour desde el que se escribió. Apagado mientras no se defina `CRM_API_KEY` (`docs/integraciones/crm.md`). El tour de origen se ve también en «Consultas» y en el correo a ventas.
- Días del OTM en el panel: el componente «Itinerario» busca en el OTM y añade el día elegido al borrador, con su texto ya limpio. Solo lectura; apagado mientras no se definan `OTM_URL` y su acceso (`docs/integraciones/otm.md`).
- El asistente vive en una barra a la derecha de todo el panel, con acciones de un clic, en lugar de en una pantalla aparte. Si guarda cambios en la página abierta, la recarga.
- Los campos de texto de una página proponen cómo seguir mientras se escribe, y un botón los redacta o mejora con los datos de la página. Límite propio: `ASSISTANT_SUGGESTION_LIMIT`.
- El asistente escribe el SEO de cada mercado en su idioma y para su viajero; ya no copia ni traduce páginas de un mercado a otro.
- Si el asistente no responde por su proveedor de IA, dice por qué: sin saldo en la API, clave rechazada o servicio saturado.
- El asistente crea páginas nuevas, siempre como borrador.
- Verificación en dos pasos por correo, además de la aplicación de autenticación, y `TWO_FACTOR_REQUIRED` para exigirla a todas las cuentas del panel. Guía para enviar desde un buzón de cPanel en `docs/integraciones/correo.md`.
- Administrador principal: el único que modifica o elimina a otros administradores, y al que nadie puede eliminar. Se fija con `PRINCIPAL_ADMIN_EMAIL`, que crea su cuenta y le envía el enlace para elegir contraseña.
- Alta de cuentas: se rechazan los correos cuyo dominio no existe o no recibe mensajes, y la persona valida su buzón («Correo validado»).
- Cuentas por invitación: quien da el alta ya no escribe contraseñas. La persona recibe un enlace, crea la suya en un formulario y entra con su correo, su contraseña y un código. «¿Olvidó su contraseña?» lleva al mismo formulario, que ahora también sirve a las cuentas con aplicación de autenticación.
- Cambio de correo de una cuenta, también la del administrador principal: el enlace llega al correo nuevo, donde la persona crea su contraseña, y el anterior sigue valiendo hasta entonces y recibe un aviso.
- El chat del asistente muestra las tablas como tablas, no como texto con barras.
- El asistente se actualiza con el despliegue: se construye, escanea y firma con las demás imágenes, desde el commit fijado en `infrastructure/release/asistente.env`. La nueva responde a cuántas páginas hay de cada tipo, que antes daba error, y se presenta como editor de contenidos.
- Corregido: el despliegue ponía el buzón de Illapa en todas las instancias del servidor, también en la de Terandes. Ahora cada una usa solo su `correo.<instancia>.env`.
- El despliegue configura el correo saliente del servidor: los datos del buzón salen de `infrastructure/release/correo.illapa.env` y su contraseña, del secreto `PRODUCTION_SMTP_PASSWORD`.
- Comprobación contra robots en la cotización y el libro de reclamaciones (Cloudflare Turnstile), apagada mientras no se definan `TURNSTILE_SITE_KEY` y `TURNSTILE_SECRET_KEY` (`docs/integraciones/turnstile.md`).
- Solicitud de cotización en dos pasos, con fecha, viajeros y resumen al enviar.
- Asistente de contenidos desplegable junto a la plataforma (`infrastructure/release/compose.asistente.yaml`): base propia, migración y arranque en la red interna.
- Servidor compartido: puertos locales configurables (`CMS_PORT`, `API_PORT`, `WEB_*_PORT`), publicación de
  solo la web en inglés (`compose.solo-en.yaml`) y proxies de confianza de la API desde el `.env`.
- Imágenes con dirección de origen: una imagen de la biblioteca puede servirse desde su sitio original
  (campo «Dirección de origen», orígenes permitidos en `IMAGE_SOURCES`).
- Despliegue continuo: cada cambio en `main` que pasa el CI se publica firmado y se despliega solo en el servidor, que no necesita el repositorio ni credenciales propias. Guiones para preparar un servidor nuevo y crear su configuración.
- Documentación: una decisión de arquitectura por archivo (`docs/adr/`), una página por integración (`docs/integraciones/`), Campañas y el asistente en el manual, y una comprobación en el CI que falla si un documento cita una ruta, un enlace o un comando que no existe.
- Publicación de versiones: una etiqueta `vX.Y.Z` construye las imágenes, las sube al registro con su inventario de componentes (SBOM), las escanea y las firma. El despliegue comprueba la firma, hace un respaldo, fija las imágenes por digest y vuelve a las anteriores si la versión no arranca sana.
- Copia cifrada de los respaldos fuera del servidor (almacén S3, pensado para Backblaze B2), simulacro de restauración que mide el tiempo de recuperación y guion de restauración real. El contenedor de respaldos se marca enfermo si lleva demasiado sin un respaldo correcto.
- Proxy inverso con TLS para el servidor (`compose.edge.yaml`): certificados automáticos, HTTP redirigido a HTTPS y un dominio por pieza.
- Política de contenido (CSP) y HSTS en el panel del CMS.
- Límites de peticiones compartidos entre réplicas, contados en PostgreSQL: formularios públicos, mensajes al asistente (`ASSISTANT_MESSAGE_LIMIT`), consultas diarias de reseñas e intentos de acceso al panel (`LOGIN_RATE_LIMIT`).
- La API borra sola las consultas ya entregadas pasado `INQUIRY_RETENTION_DAYS` (si se define).
- Rotación de los registros de los contenedores, tope de memoria por servicio y tiempo máximo por consulta a la base.
- Observabilidad de la API: registros JSON con identificador de petición (`X-Request-Id`), métricas en `GET /metrics` (con `METRICS_TOKEN`), trazas por OTLP (`OTEL_EXPORTER_OTLP_ENDPOINT`) y alertas en formato Prometheus. Guía en `docs/OPERACION.md`.
- Componente «Reseñas»: opiniones de Google Maps y de Tripadvisor, pedidas a su fuente en el momento por la API (`GET /v1/reviews`) y mostradas con la atribución que cada una exige. Apagado mientras no se definan las claves y los lugares permitidos (`docs/integraciones`).
- Nuevo diseño de la web: cabecera flotante, tipografías Manrope e Inter, listado de tours con
  filtros, buscador de viaje en la portada y pie sin formulario (#35).
- Componente «Campañas»: paquetes con salida, precio, servicios y disponibilidad (#35).
- Chat del asistente de contenidos en el panel, desactivado mientras no se defina `ASSISTANT_URL` (#35).
- Arquitectura por destinos, enlazado automático, libro de reclamaciones, plantillas de página y
  componente «Equipo» (#33).
- Verificación en dos pasos, papelera y medios con dueño en el CMS (#32).
- Un despliegue de la web por mercado (#31).
- Escaneo de seguridad en el CI (dependencias, secretos e imágenes), Dependabot y documentos de
  gobernanza.
- Rediseño de la web: tipografía, espacios, cabecera, pie y tarjetas de 320 a 2560 px, menú con botón de cerrar, y listado del blog con buscador, tours y destinos al lado.
- Los tours cuyo botón de reserva lleva a WhatsApp calculan el total por fecha, adultos y niños y envían la solicitud escrita.
- El formulario de contacto pide la cotización en dos pasos (viaje y datos de contacto) y guarda la página o el tour desde el que se escribe. Con las claves de Turnstile, los formularios públicos rechazan los envíos de robots; sin ellas, funciona igual.
- Páginas de experiencias, selecciones de tours y campañas con fecha de salida fija, migas de pan por sección e índice en las guías largas.

### Cambiado

- Las tarjetas automáticas muestran primero lo más afín a la página (temas en común, título y lugares por los que pasa el tour) y, si se limitan a una plantilla y nada es afín, ofrecen unas pocas: ningún artículo se queda sin enlaces a tours.
- El título para buscadores que escribe el editor se usa tal cual, sin añadirle la marca, y admite hasta 160 caracteres; la descripción, hasta 400.
- Un slug escrito a mano se respeta entero (hasta 200 caracteres); antes se recortaba a 80. El que sale del título sigue limitado a 80.
- Panel del CMS más fácil de recorrer: menú lateral por tareas, siempre visible en portátiles, con accesos directos a tours, destinos y artículos; inicio con botones para crear, lo pendiente y lo último editado; filtros de un clic y estados con color en la lista de páginas; columna derecha de la página agrupada; y selector de sitio también en Consultas, Reclamaciones y Asistente.
- El asistente se despliega con OpenAI o con Anthropic (`ASSISTANT_MODEL`, `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`, `ASSISTANT_TEMPERATURE`). Sin clave el asistente no arranca: se añade a `COMPOSE_FILE` solo con la clave definida.
- TypeScript 7.1 compila y comprueba los tipos (`tsc`, también el chequeo de `next build`). La API de TypeScript 6 sigue instalada como `typescript` para typescript-eslint y openapi-typescript, que aún no admiten TypeScript 7.
- Node 26.15.1 (LTS) en las imágenes, el CI y el desarrollo. Node 26 ya no incluye corepack: las imágenes instalan una versión exacta de pnpm, con su SHA-512 comprobado.
- Dependencias al día: Payload 3.97, Next 16.5, React 19.3, NestJS 12.7, Fastify 5.12.10 y ESLint 10; el CI usa `actions/checkout` 7, `actions/setup-node` 7 y `pnpm/action-setup` 6.
- La web usa los colores de la marca Illapa (verde `#01642e` y naranja `#f68f35`), con contraste AA en textos y botones.
- **Variable nueva obligatoria:** `PLATFORM_TOKEN_SECRET` sustituye a `INQUIRY_ADMIN_TOKEN`. El panel habla con la API directamente, con un token de cinco minutos por persona y un cliente tipado generado desde los contratos OpenAPI; el CMS ya no reenvía peticiones de consultas ni de reclamaciones.
- API organizada en módulos de Nest, con un archivo por capa.
- El chat del asistente de contenidos pasa por la API, que deja constancia de cada uso. El asistente ya no recibe la sesión del editor: recibe un permiso de diez minutos que solo abre las cinco rutas que necesita, solo guarda borradores y deja de valer al cerrar sesión. `ASSISTANT_URL` se configura ahora en la API, no en el CMS.
- El CMS avisa a la API con un webhook firmado cuando cambia el contenido; descartar la caché de las webs y avisar a los buscadores (IndexNow) pasa a la API. `WEB_REVALIDATE_URLS`, `REVALIDATE_SECRET` e `INDEXNOW_KEY` se configuran ahora en la API, no en el CMS (en Docker Compose no cambia nada).
- Código compartido en los paquetes `@platform/kernel` y `@platform/contracts`; el CI impide que una aplicación importe de otra y que el código duplicado supere el 0,5 %.
- CMS reconstruido sobre Payload nativo y web por componentes (#30).
- Acciones de GitHub e imágenes base fijadas por hash.

### Corregido

- El asistente responde con el modelo de Anthropic por defecto: `ASSISTANT_TEMPERATURE` sin definir ya no envía una temperatura que ese modelo rechaza (`docs/integraciones/asistente.md`).
- El primer despliegue del servicio de imágenes se detenía en el respaldo previo, y la segunda instancia del servidor habría chocado con su puerto.
- La imagen del CMS ya no lleva la copia de `node-tar` con avisos de seguridad altos que incluye pnpm 11.29.1: frenaba el escaneo del CI y, con él, cualquier publicación.

- El menú ya no se sale de la pantalla en español a 1280 píxeles de ancho.
- El itinerario y las respuestas de las preguntas respetan los saltos de línea del editor.
- `robots.txt` se genera al pedirlo. Antes quedaba fijado al construir la imagen, cerrado a los buscadores aunque se abriera la indexación.
- Copiar a otro sitio una página publicada que tenía un borrador pendiente la quitaba de la web; ahora la original no cambia.
- La firma y la comprobación de firma de las imágenes usan la sesión del registro: contra un registro privado fallaban por falta de credenciales.
- El botón flotante de WhatsApp incluye su texto visible en el nombre que leen los lectores de pantalla y el control por voz (WCAG 2.5.3).
- Un robot que pedía muchas direcciones distintas agotaba el cupo de lecturas del CMS y dejaba las tres webs sin contenido durante un minuto: las webs se identifican ahora ante el CMS (`CMS_READER_SECRET`) y cada una limita las páginas por visitante (`WEB_RATE_LIMIT`).
- El contenedor de migración del CMS ya no descarga ni reinstala las dependencias en cada arranque (ocurría desde pnpm 11.29.1) y ejecuta la migración sin privilegios de root.
- Contraste del naranja de botones y etiquetas (WCAG AA) y desbordes de la cabecera y el pie en
  teléfonos (#35).

### Seguridad

- El panel ya no pide el avatar de cada cuenta a Gravatar: no sale hacia un tercero la huella del correo.
- La política de contenido de la web usa un nonce por respuesta en lugar de admitir cualquier guion o estilo en línea.
- Las tipografías (Inter y Manrope) están en el repositorio con su licencia: la compilación ya no las descarga de Google.
- Pedir una contraseña nueva e iniciar sesión tienen un tope por visitante: ya no sirven para inundar un buzón ni para probar contraseñas sin freno.
- `esbuild` transitivo actualizado por el aviso GHSA-67mh-4wv8-2f99.
