# Arquitectura

## Principio

El CMS decide **qué** contenido hay y **en qué orden**; la web decide **cómo se ve**. Entre ambos solo existe un contrato de lectura (`packages/contracts`). Así se puede cambiar la tecnología de presentación sin tocar el contenido, y al revés.

```text
Administradores y editores
          │
     CMS (Payload) ──── PostgreSQL
          │  contrato público (content.ts · openapi.json)
     Web (Next.js), un despliegue por mercado      API (NestJS): consultas e integraciones
     ├─ web-en  → dominio del mercado en inglés
     ├─ web-es  → dominio del mercado en español
     └─ web-pt  → dominio del mercado en portugués

     Imágenes (apps/images): el CMS las sube; los navegadores las piden a su dominio
```

## Modelo de contenido

| Concepto       | Alcance         | Qué es                                                                                                                                                                                                                            |
| -------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Componente** | Global (código) | Un tipo de bloque del catálogo: portada, texto, cifras, itinerario, preguntas frecuentes… Cada uno tiene su archivo en `apps/cms/src/catalog/` (campos y proyección) y su carpeta en `apps/web/src/components/blocks/` (aspecto). |
| **Plantilla**  | Global (CMS)    | Lista ordenada de componentes: Home, Tour, Blog… La comparten todos los sitios, para que todos los mercados tengan el mismo diseño.                                                                                               |
| **Página**     | Por sitio       | Usa una plantilla y guarda **sus** datos de cada componente. Tiene borrador, publicación e historial de versiones.                                                                                                                |
| **Categoría**  | Por sitio       | Agrupa páginas y forma la primera parte de su ruta (`/destinos/cusco/…`).                                                                                                                                                         |
| **Sitio**      | —               | Un mercado: idioma, dirección pública, menú, pie y contacto.                                                                                                                                                                      |

### Arquitectura de contenido para buscadores

El sitio combina **silos semánticos**, **grupos de temas** (_topic clusters_) y **enlaces transversales** que llevan hacia los tours. Se organiza en cuatro pilares, uno por intención de búsqueda:

| Pilar        | Inglés           | Español          | Portugués        | Para qué sirve                                                    |
| ------------ | ---------------- | ---------------- | ---------------- | ----------------------------------------------------------------- |
| Destinos     | `/destinations/` | `/destinos/`     | `/destinos/`     | Posicionar lugares: Cusco, Machu Picchu, Valle Sagrado…           |
| Experiencias | `/experiences/`  | `/experiencias/` | `/experiencias/` | Posicionar formas de viajar: trekking, turismo cultural, aventura |
| Tours        | `/tours/`        | `/tours/`        | `/passeios/`     | Captar a quien quiere reservar o pedir una cotización             |
| Guía         | `/blog/`         | `/blog/`         | `/blog/`         | Responder preguntas de viajeros                                   |

Los pilares son categorías del CMS, no código: la siembra los define en `apps/cms/seed/content/sections.ts`. La web solo reconoce la dirección de las secciones de artículos (la guía y «Viaje responsable»), para darles su propio listado (`hasArticles` en `components/page/layout.ts`): si cambia ese slug, hay que añadirlo allí.

Fuera de los pilares quedan las páginas de marca (`/viaje-responsable/`, con lo que la empresa hace por el ambiente y las comunidades).

Las selecciones de tours y la página de campañas pertenecen al pilar de tours, pero con dirección propia: si fueran páginas de su categoría, saldrían en el listado como si fueran un tour. Lo que las une al pilar es el submenú, del que también salen sus migas.

**Una página, una dirección.** Los tours y la guía conservan las direcciones de illapa.com (`/tours/trekking/…`, `/blog/…`): ya tienen posición en los buscadores y el importador de WordPress crea las páginas con ellas. Cada tour cuelga de una subcarpeta de su pilar; sus destinos y su experiencia son **temas**, que no tocan la dirección. El listado `/tours/trekking/` compara tours y `/experiencias/trekking/` explica la forma de viajar: conviene que sus títulos y textos no se repitan.

Cada tipo de página es una plantilla, y la web decide su maquetación (`components/page/layout.ts`): portada, tour, listado o página pilar, listado de la guía, artículo (guía, atractivo, cultura, festividad y cualquier plantilla nueva) y página libre.

| Tipo                       | Ejemplo de ruta                       | Cómo se forma                                                                                                              |
| -------------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Destino (página pilar)     | `/destinos/cusco/`                    | Página marcada como **portada de su categoría**: ocupa la dirección de la categoría                                        |
| Experiencia (página pilar) | `/experiencias/trekking/`             | Igual que un destino, con la plantilla «Experiencia»                                                                       |
| Atractivo                  | `/destinos/cusco/sacsayhuaman/`       | Página de la categoría del destino                                                                                         |
| Tour                       | `/tours/trekking/camino-inca-2-dias/` | Página de una subcategoría de tours, con sus destinos y experiencias como temas                                            |
| Listado                    | `/tours/`                             | Automático: las páginas de la categoría y de sus subcategorías, y las que la llevan como tema; paginado (`?page=2`)        |
| Guía, cultura, festividad  | `/blog/mal-de-altura-en-cusco/`       | Página de la categoría de la guía                                                                                          |
| Guía pilar                 | `/blog/machu-picchu/`                 | Artículo de la guía que resume un tema y enlaza a los demás; con cuatro títulos o más, la web le pone un índice            |
| Selección de tours         | `/tours-machu-picchu/`                | Página sin categoría, con la plantilla «Selección de tours» y el lugar como único tema                                     |
| Campañas                   | `/ofertas-tours-peru/`                | Portada de la categoría «Campañas», con los lugares de sus campañas como temas; cada salida es una página de esa categoría |

**Grupos de temas.** Machu Picchu y Cusco ya están completos. Con Machu Picchu como ejemplo: Cada página responde a una intención distinta, con su propio título, y no repite a las demás:

| Página                                                               | Responde a           | Enlaza a                                   |
| -------------------------------------------------------------------- | -------------------- | ------------------------------------------ |
| `/destinos/machu-picchu/`                                            | Conocer el lugar     | Guía pilar, selección de tours, tours      |
| `/blog/machu-picchu/`                                                | Planificar la visita | Sus artículos, destino, selección de tours |
| `/blog/mejor-epoca-para-visitar-machu-picchu/` y los demás artículos | Resolver una duda    | Guía pilar, selección de tours             |
| `/tours-machu-picchu/`                                               | Comparar qué comprar | Tours, guía pilar, destinos                |
| `/tours/trekking/camino-inca-2-dias/`                                | Reservar o cotizar   | Destino, guías                             |

Una selección de tours solo se crea si hay demanda y varios tours que comparar. Si casi todos los tours pasan por el lugar, como en Cusco, se eligen a mano: una lista automática repetiría el catálogo y competiría con él.

En la siembra, la estructura es común (`apps/cms/seed/content/clusters.ts`) y cada grupo es un archivo de contenido (`machu-picchu.ts`, `cusco.ts`). Para añadir otro: su archivo, su dirección y su cierre de artículo en `sections.ts`, y su nombre en `index.ts`.

**Campañas.** Una campaña dura semanas; su página, siempre. Todas viven en una sola dirección fija por mercado, que conserva sus enlaces y su posición cuando una termina. Esa página es la portada de la categoría «Campañas», y de ella cuelga una ficha por salida (`/ofertas-tours-peru/semana-santa/`), con la plantilla «Campaña»: la de un tour, pero con la fecha puesta en lugar del calendario. La dirección no lleva el año, para reutilizarla en la salida siguiente. A ella llevan el menú de tours, el pie, las selecciones de tours y los destinos con campaña; ella lleva a los tours con fecha libre, a las guías y a sus destinos. El botón «Ver detalles» de cada campaña abre su ficha. En la siembra: `campaigns.ts` (página y tarjetas) y `departures.ts` (salidas), en `apps/cms/seed/content/`.

**Migas de pan.** Salen en todas las páginas menos la portada: pilar, categoría y página (`apps/web/src/lib/trail.ts`). El pilar se deduce del menú principal (por la dirección de la página o por estar en su submenú), así que un pilar que se quite del menú desaparece de las migas. Los datos estructurados usan el mismo camino.

**Enlazado entre pilares.** Una página tiene una categoría (que forma su dirección) y **temas**: otras categorías con las que se relaciona, que no tocan la dirección. De ahí salen casi todos los enlaces:

| Desde            | Hacia                                          | Cómo                                                           |
| ---------------- | ---------------------------------------------- | -------------------------------------------------------------- |
| Destino          | Sus tours y guías; sus experiencias            | Tarjetas automáticas; las experiencias se eligen a mano        |
| Experiencia      | Sus tours y guías; sus destinos                | Tarjetas automáticas; los destinos se eligen a mano            |
| Artículo de guía | Sus destinos y experiencias; tours para viajar | Lista de temas, y tarjetas automáticas de tours al final       |
| Tour             | Sus destinos y experiencias; guías             | Lista de temas, y tarjetas automáticas de guías; ahí se cotiza |

El componente «Tarjetas de páginas» en modo automático muestra las páginas publicadas que comparten categoría o tema con la actual, filtradas por plantilla (`apps/cms/src/public/related.ts`). Publicar un tour con los temas «Cusco» y «Trekking» lo hace aparecer en las dos páginas pilar sin editar nada más. Las páginas pilar de destinos y experiencias no llevan temas: si un destino llevara «Trekking», mostraría todos los tours de trekking, también los que no pasan por él.

Además, los textos enlazan a mano hacia lo que mencionan. En la siembra se escribe como un enlace de Markdown cuya dirección es la clave de una página o categoría (`apps/cms/seed/content/links.ts`); en el CMS, con el botón de enlace del editor.

**Si cambia la dirección de un pilar,** sus páginas publicadas redirigen solas, pero su listado automático no: hay que añadir a mano la redirección de la dirección antigua. También hay que revisar los enlaces escritos en menús, pie y botones.

**Lo que lee un buscador o un asistente de IA** (`apps/web/src/lib/structured-data.ts`): la organización en la portada; migas en todas las demás; viaje con precio en un tour; lugar con coordenadas en un atractivo o destino; artículo con autor, fecha de publicación y de revisión; lista en los listados; y preguntas frecuentes donde las haya. Cada página declara su canónica, sus equivalentes en los otros dominios (`hreflang`) y el idioma por defecto (`x-default`).

**Avisos y rastreo.** Con `INDEXNOW_KEY`, la API avisa de cada publicación a Bing y a los buscadores que usan su índice (el CMS solo le dice qué dirección se publicó). `robots.txt` permite de forma explícita a los rastreadores de asistentes de IA (`ALLOW_AI_CRAWLERS=false` los cierra).

**Migración desde un sitio anterior.** Las redirecciones admiten como origen cualquier dirección antigua (también con mayúsculas o `.pdf`) y como destino una ruta del sitio o una dirección de otro dominio; se cargan en bloque desde la lista de redirecciones. La web responde con una redirección permanente (308).

### Cómo se propaga una plantilla

Cada fila de la plantilla (una _ranura_) tiene un identificador estable. Cada bloque de una página recuerda qué ranura ocupa. Al **leer** una página, el CMS ordena sus bloques según el orden vigente de la plantilla (`apps/cms/src/collections/pages/composition.ts`):

- **Reordenar** la plantilla cambia todas sus páginas, en todos los sitios, al instante y sin reescribir ninguna.
- **Añadir** un componente lo hace aparecer vacío en todas; la web no muestra componentes sin contenido.
- **Quitar** un componente lo retira de todas.
- Los **datos** son de cada página: un FAQ puede tener 5 preguntas en un tour y 7 en otro; un itinerario, 5 días o 8.

Una página sin plantilla es libre: sus componentes se añaden y ordenan en la propia página.

### Añadir un componente nuevo

1. `packages/contracts/content.ts`: su nombre en `componentTypes` y sus datos en `Component`.
2. `apps/cms/src/catalog/<tipo>.ts`: sus campos en el panel (con etiquetas en los tres idiomas) y su proyección al contrato; se registra en `catalog/index.ts`.
3. `apps/web/src/components/blocks/<tipo>/`: su componente y su hoja de estilos; se registra en `blocks/index.tsx`.
4. `pnpm --filter @platform/cms generate:types` y `migrate:create <nombre>`.

TypeScript falla si falta algún paso: el catálogo del CMS y el registro de la web exigen todos los tipos del contrato.

## Código compartido y límites entre servicios

Lo que sirve a más de una aplicación vive una sola vez en `packages/` y se importa por su nombre:

| Paquete               | Qué contiene                                                                                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@platform/kernel`    | Utilidades puras (`packages/kernel/src`): comparación de secretos y token `Bearer`, tokens de servicio, límite de peticiones (en memoria y compartido), política de contenido, lectura de variables y del servidor de correo. |
| `@platform/contracts` | Los contratos: tipos (`packages/contracts/content.ts`), las descripciones OpenAPI y el cliente tipado de la API (`client.ts`, con tipos generados por `pnpm contracts:generate`).                                             |

Las dependencias van en una sola dirección: las aplicaciones dependen de los paquetes, y `kernel` no depende de nadie. Ambos paquetes se compilan al instalar; tras cambiar su código, `pnpm --filter @platform/kernel build` (o `@platform/contracts`).

El CI lo hace cumplir:

- **Límites** (`eslint.boundaries.mjs`, dentro de `pnpm lint`): ninguna aplicación importa código de otra ni entra en `packages/` por ruta relativa.
- **Duplicados** (`pnpm duplicates`, configurado en `.jscpd.json`): falla si el código repetido supera el 0,5 %.

## Organización del código

La misma regla en todas las aplicaciones: **lo que es global o reutilizable vive aparte; lo especializado, en su propia carpeta**.

```text
apps/cms/src/
  shared/          Global: roles y permisos, sitio activo, idiomas y mensajes de error, rutas,
                   registro de actividad, límite de peticiones, aviso a las webs
  catalog/         Catálogo de componentes: un archivo por tipo (campos + proyección)
    shared/        Campos y lecturas que comparten los componentes
  collections/     Una carpeta por colección: pages/ (hooks, composición, vista previa),
                   templates/, sites/, categories/, media/, redirects/, users/, activity/, settings/
  public/          Lectura pública: endpoints y proyección de página y de sitio
  inquiries/       Consultas de la web (a través de la API)
  admin/           Interfaz del panel, por ámbito: shared/, site/, dashboard/, pages/,
                   templates/, inquiries/, activity/

apps/cms/seed/     Siembra de demostración, fuera del código de producción: run.ts y content/
                   (un archivo por tipo de página). Solo la usa la siembra.

apps/web/src/
  styles/          Global: tokens de diseño (color, tipografía, espacio), base y piezas comunes
  lib/             Global: lectura del CMS, sitio, imágenes, datos estructurados y
                   messages/ (un archivo por idioma)
  components/
    ui/            Piezas reutilizables: sección y título, botón, icono, carrusel, imagen, texto
    layout/        Documento del sitio: header/, footer/, idiomas, redes, tipografías
    page/          Maquetación de una página según su plantilla (layout.ts) y vista previa
    forms/         Solicitud de cotización y hoja de reclamación
    blocks/        Un componente por carpeta, con su hoja de estilos: hero/, stats/, itinerary/…
  app/             Rutas

apps/api/src/
  bootstrap/       Arranque del servidor
  core/            Global: configuración, base de datos, errores, correo y las políticas comunes
                   (token del panel, puerta de los formularios públicos)
  modules/         Un módulo por capacidad: inquiry/, claim/, webhooks/, assistant/, health/. Dentro, un archivo por capa:
                   contrato, controlador, servicio, repositorio, cliente de correo y trabajo periódico

apps/images/src/   Servicio de imágenes: rutas, transformación (iloveimg, squoosh) y archivos
```

Cambiar un color, una tipografía o un espaciado de toda la web es editar `styles/tokens.css`. Cambiar cómo se ve un componente es editar su carpeta; nada más depende de ella.

### Maquetación por plantilla

El CMS entrega los componentes en el orden de la plantilla y la web decide dónde va cada uno (`components/page/layout.ts`): en la portada y en los listados, todos a lo ancho; en un **tour** y en un **artículo**, la portada arriba, el contenido en una columna, el contacto en una barra lateral fija y las páginas relacionadas debajo.

## Despliegue

Cada pieza es un contenedor: `postgres`, `cms`, `api`, `images`, una `web` por mercado y `backup`. Un solo `Dockerfile` produce cinco imágenes: la del CMS (el panel compilado, el código de sus colecciones —lo leen las migraciones y la siembra— y sus dependencias de producción), la de la web (solo el servidor compilado), la de la API (solo el código compilado y sus dependencias de producción), la del servicio de imágenes (igual) y la de respaldos (el cliente de PostgreSQL y las herramientas de cifrado y copia, sin código de la plataforma). La web es el mismo código para todos; `SITE_ID` decide qué sitio sirve y el CMS le entrega su idioma, su menú y la dirección de los demás mercados, así que añadir un mercado es crear el sitio en el panel y levantar otro contenedor de la web. En local cada mercado usa un puerto; en producción, un dominio detrás de un proxy con HTTPS.

Los contenedores de la aplicación corren con un usuario sin privilegios, sin capacidades de Linux y sin posibilidad de escalar. PostgreSQL no publica puertos: solo lo alcanzan los servicios de la red interna.

**Caché.** La web reutiliza lo leído del CMS durante `CMS_CACHE_SECONDS`. Cuando se publica o cambia algo, el CMS envía un aviso firmado a la API (`POST /v1/webhooks/content`) y esta pide a cada web que descarte su caché (`POST /api/revalidate`, con un secreto compartido): lo publicado se ve al instante y las visitas no consultan el CMS cada vez. La vista previa nunca se cachea.

**Observabilidad.** La API escribe registros JSON con el identificador de cada petición, entrega métricas en formato Prometheus y envía trazas por OTLP a cualquier colector; las alertas están en `infrastructure/observability`. Cómo leerlo todo: `docs/OPERACION.md`.

**Respaldos.** El contenedor `backup` guarda periódicamente las dos bases y las imágenes (las del CMS y las de su servicio) y, si se configura un almacén externo, sube una copia cifrada con una clave pública cuya privada no está en el servidor. `restore-drill.sh` ensaya la restauración desde esa copia en bases temporales y `restore.sh` la hace de verdad (ver [OPERACION.md](OPERACION.md#respaldos-y-recuperación)).

**Versiones.** Una etiqueta `vX.Y.Z` publica las imágenes en el registro, con su inventario de componentes y firmadas; el servidor solo despliega imágenes con firma válida, fijadas por digest, y vuelve a las anteriores si la versión no arranca sana (ver [OPERACION.md](OPERACION.md#versiones-y-despliegue)).

## Seguridad

- La API del panel no entrega nada sin sesión; el público solo recibe la proyección de `/api/public`.
- La sesión por cookie solo se acepta desde el origen del propio panel; con HTTPS la cookie es segura.
- Contraseñas de 12 caracteres o más y bloqueo tras 5 intentos fallidos.
- Cada persona crea su contraseña con un enlace que llega a su buzón (`apps/cms/src/collections/users/invitation.ts`); el servidor descarta la que envíe quien da el alta. El permiso del enlace viaja tras la almohadilla, así que no queda en los registros, y usarlo no abre sesión: después se entra con contraseña y código.
- La biblioteca no admite SVG, y los archivos subidos se sirven con una política que impide ejecutar nada.
- La web y el panel envían una política de contenido con un nonce por respuesta: un guion en línea que no lo lleve no se ejecuta (en la web, tampoco un estilo). Las tipografías están en el repositorio; el navegador no pide nada a terceros para pintarlas, y el panel tampoco pide avatares a Gravatar.
- Con HTTPS, la web, el panel y la API envían HSTS. En el servidor el TLS lo termina el proxy inverso de `compose.edge.yaml`.
- El panel no se puede enmarcar; la web solo carga recursos de su CMS, su API y los proveedores de mapa y vídeo, y solo el CMS puede enmarcar la vista previa.
- Iniciar sesión, pedir una contraseña nueva, enviar un formulario y escribir al asistente tienen un tope por visitante o persona, contado en PostgreSQL para que valga con varias réplicas (`docs/OPERACION.md`).
- Los endpoints públicos del CMS limitan las peticiones por origen (`PUBLIC_RATE_LIMIT`, 600 por minuto); pasado el límite responden 429. El origen es la IP que añadió a `X-Forwarded-For` el último proxy de confianza (`TRUSTED_PROXY_HOPS`, 1 por defecto), nunca la que escribe el cliente al principio de la lista.
- **Verificación en dos pasos** opcional por cuenta o exigida a todas (`TWO_FACTOR_REQUIRED`), con códigos TOTP de cualquier aplicación de autenticación o con códigos por correo. La clave TOTP se guarda cifrada con el secreto del CMS y nunca sale por la API; del código por correo se guarda solo su huella, sirve una vez, caduca en 10 minutos y admite 5 intentos. La restablece quien manda sobre esa cuenta (`outranks`).
- **Biblioteca de medios:** los archivos son públicos, pero el listado exige sesión; cada imagen la modifica o borra quien la subió, o un administrador.
- **Papelera:** una página borrada se puede restaurar; deja de ser pública en cuanto se borra.
- No se puede borrar una plantilla, una categoría o un sitio mientras otros documentos los usen.
- Los errores del servidor se muestran en el idioma del panel de quien hace la petición.
- `pnpm audit --prod` forma parte de las comprobaciones; las dependencias transitivas con avisos se fijan en `pnpm-workspace.yaml`.

## Roles y permisos

Tres roles (`apps/cms/src/shared/access.ts`). El **jefe de área** tiene los permisos del editor y además:

- gestiona las cuentas de los editores de su área (`outranks`) y ve a toda su gente y su actividad;
- aprueba páginas en los sitios que exigen aprobación.

|                                    | Administrador global    | Editor                                |
| ---------------------------------- | ----------------------- | ------------------------------------- |
| Sitios                             | Todos                   | Los que tenga asignados               |
| Páginas, categorías, imágenes      | Crear, editar, publicar | Crear, editar, publicar en sus sitios |
| Plantillas                         | Crear, editar, eliminar | Editar (reordenar)                    |
| Menú, pie y contacto del sitio     | Sí                      | En sus sitios                         |
| Usuarios, sitios nuevos, actividad | Sí                      | No (el jefe, las personas de su área) |

**Administrador principal** (`apps/cms/src/collections/users/hierarchy.ts`). Hay uno, y un índice de la base impide que haya dos. Es el único que modifica o elimina a otros administradores, y a él no lo elimina nadie, tampoco la API local. Lo es la primera cuenta de la plataforma o la que diga `PRINCIPAL_ADMIN_EMAIL`, que se aplica al arrancar, una vez por cada valor (`principalSource`); desde el panel no se concede.

**Áreas** (`apps/cms/src/collections/areas/`). Son los grupos en que se reparten las cuentas, una por persona. `apps/cms/src/collections/users/area.ts` hace encajar cada cuenta en la suya en cada guardado, venga del panel o de la API: los sitios de un jefe son los del área, los de un editor son parte de ellos, y lo que un jefe da de alta es siempre un editor de su área. Al cambiar los sitios de un área se reajustan sus cuentas en la misma transacción. `usesApi` marca las áreas de programadores. En los tokens para la API, un jefe viaja como `editor`.

**Correo de cada cuenta** (`apps/cms/src/collections/users/mailbox.ts`). Al escribirlo se comprueba en el DNS que su dominio recibe correo. Que el buzón exista y sea de esa persona lo prueba el código que recibe en su primer acceso (`emailVerifiedAt`). Sin `SMTP_HOST` no se aplica ninguna de las dos cosas.

**Cambio de correo** (`apps/cms/src/collections/users/emailChange.ts`). El correo de una cuenta en uso no se escribe en la ficha ni por la API: queda pendiente 24 horas y el actual sigue valiendo hasta que se abre el enlace enviado al nuevo y se crea allí la contraseña. Quien cambia el suyo lo pide con un código y lo confirma con su contraseña actual; así no basta una sesión abierta, ni recibir por error el enlace. El correo anterior recibe un aviso al pedirlo y otro al completarse, que cierra todas las sesiones. Recuperar la contraseña anula el cambio pendiente. Del permiso del enlace se guarda solo su huella.

**Políticas de publicación.** Cada sitio puede exigir aprobación: el editor marca su página como «Lista para revisar» y solo un jefe de área o un administrador la publica (también si la programa). En **Políticas**, el administrador decide si los editores pueden reordenar las plantillas, que afectan a todos los mercados.

Los permisos se comprueban en el servidor en cada operación (panel, REST y API local). El **sitio activo** del selector es una preferencia del navegador: filtra los listados y decide dónde se crea, pero nunca amplía permisos. El panel se muestra en el idioma del sitio activo.

Cada inicio de sesión, alta, edición, publicación y baja queda en un registro de actividad que nadie puede escribir ni alterar por la API; el administrador lo ve bajo la tabla de usuarios y en la ficha de cada cuenta.

## Lectura pública

Siete operaciones GET (`apps/cms/src/public`), descritas en `packages/contracts/openapi.json`:

- `/api/public/site?site=` — identidad, menú, pie y contacto.
- `/api/public/page?site=&path=` — página publicada con sus componentes ya ordenados. Para la ruta de una categoría sin página propia, el listado de sus páginas.
- `/api/public/preview?id=&token=` — borrador guardado; exige el enlace firmado (HMAC con caducidad) que genera el CMS.
- `/api/public/paths?site=` — rutas publicadas, para el sitemap.
- `/api/public/pages`, `/api/public/document?id=` y `/api/public/categories` — lo publicado como catálogo, con filtros (`apps/cms/src/public/catalog.ts`). Lo lee la API para otros sistemas; lo oculto a los buscadores no sale.

Si una página cambió de ruta, la respuesta 404 de `page` indica la ruta nueva (`redirect`) y la web responde con una redirección permanente.

La proyección (la de cada componente en `catalog/` y las de página y sitio en `public/`) es una lista cerrada de campos: nada que no esté ahí sale del CMS. El texto enriquecido se reduce a nodos seguros; la web nunca recibe HTML.

## Vista previa

El editor ve su borrador renderizado por la web real, dentro del panel. El CMS abre `<web>/preview/<sitio>/?id=…&token=…`; la web reenvía el enlace al CMS, que valida la firma, y se vuelve a pintar cada vez que el borrador se guarda. La web no guarda secretos ni cookies, y responde con `noindex`, `no-store` y `frame-ancestors` limitado al CMS.

## Idiomas, copias y SEO

- **Copiar a otro sitio.** Desde una página, «Copiar a otro sitio» crea un borrador con el mismo contenido en otro mercado, listo para traducir. Las dos quedan enlazadas (`translationKey`): la web las declara como la misma página en distinto idioma (`hreflang`).
- **Imágenes.** La biblioteca es común; cada imagen puede tener un texto alternativo, un título y un nombre en su dirección por idioma, y cada sitio usa los suyos (ver «Imágenes»).
- **Redirecciones.** Al publicar una página cuya ruta cambió, la antigua queda redirigida a la nueva (colección Redirecciones; también se pueden añadir a mano).
- **Publicación programada.** Una página se puede programar; el servidor del CMS revisa cada minuto si hay algo por publicar.
- **SEO técnico en la web.** Canónica y `hreflang` por página, datos estructurados (migas, viaje con precio, artículo, preguntas frecuentes) generados del contenido, y `/sitemap.xml` con las rutas que entrega el CMS.

## Consultas

El formulario de contacto pide una cotización en dos pasos: el viaje (fecha, adultos y niños) y los datos de contacto. La web añade sola el nombre del tour o de la página, y en las campañas la salida fija. Todo se escribe ordenado al principio del mensaje (`apps/web/src/lib/quote.ts`). Si el envío falla, la misma solicitud se abre escrita en WhatsApp.

El formulario de contacto de la web envía la consulta a la API (`POST /v1/inquiries`), que la valida, limita el abuso y la guarda en **su propia base de datos** (`inquiry_api`), separada de la del CMS. El CMS no accede a esa base ni reenvía peticiones: la vista «Consultas» del panel (solo administradores) habla con la API con el cliente tipado de `@platform/contracts` y un token de cinco minutos que el CMS firma para quien tiene la sesión (`PLATFORM_TOKEN_SECRET`); la sesión del CMS nunca llega a la API. Si la API no responde, el formulario conserva lo escrito y ofrece WhatsApp. Con las claves de Turnstile, la API exige además una prueba de que envía una persona ([Turnstile](integraciones/turnstile.md)). Con `INQUIRY_NOTIFY_TO`, cada consulta se envía además por correo a ventas (con «Responder a» apuntando a la persona); si el correo falla, la cola de entrega lo reintenta.

## API para otros sistemas

Un CRM, una agencia u otra plataforma entra por la API, nunca por el CMS. Guía: [API para otros sistemas](integraciones/api.md); por qué así: [ADR 15](adr/0015-claves-para-otros-sistemas.md).

1. **Clave** (`apps/api/src/modules/keys`). Un administrador la crea en el panel con sus permisos, mercados, caducidad y límite. Un programador del equipo crea las suyas: el CMS lo dice en su token (`api: own`) y la API guarda de quién es cada una. Si deja de programar, el CMS pide anularlas (`apps/cms/src/shared/apiKeys.ts`). La base (`access.keys`) guarda solo su huella.
2. **Contenido** (`apps/api/src/modules/content`). La API lee el catálogo del CMS por la red interna, lo guarda un minuto en memoria y lo entrega con una forma estable, que no cambia con los componentes de la web.
3. **Leads** (`apps/api/src/modules/leads`). Se leen por tandas y se reciben de otras empresas: entran en las mismas consultas, con el nombre de quien los envió.
4. **Documentación** (`apps/api/src/modules/docs`). `/docs` se genera del contrato OpenAPI, el mismo que valida las peticiones.
5. **Uso** (`apps/api/src/modules/keys/uses.gate.ts`). Al responder, cada petición con clave suma en `access.uses`: hora, clave, huella del origen, acción, resultado y elementos entregados. De ahí salen la vista «Uso de la API» y sus avisos. Anotar no retrasa la respuesta, y si falla queda en el registro.

## Imágenes

Con `IMAGES_PUBLIC_URL`, los archivos viven en su propio servicio (`apps/images`) y el CMS guarda solo la ficha. Cada pieza hace una cosa:

1. **CMS.** Recibe el archivo de quien edita y lo envía firmado al servicio, por la red interna (`apps/cms/src/collections/media/hooks.ts`). Guarda el identificador que recibe, los textos de cada mercado y el nombre de la dirección, y declara a la web con qué dirección se muestra (`apps/cms/src/shared/images.ts`).
2. **Servicio de imágenes.** Endereza la foto, le quita los datos de la cámara, genera hasta cuatro anchos (480, 720, 1200 y 1920 píxeles) y un recorte por cada forma que usan las plantillas (2:1, 3:2, 3:4 y 1:1, `packages/kernel/src/images.ts`) en WebP, de 300 KB como mucho, y los sirve con una caché de un año. El archivo que se subió no se guarda. No sabe de mercados ni de páginas.
3. **Web.** Ofrece al navegador los anchos disponibles (`srcset`) para que cada pantalla baje el suyo, y en el móvil el otro recorte o la otra foto (`<picture>`) donde el hueco cambia de forma.

Qué recorte y qué ancho necesita cada hueco está en una sola tabla, `apps/cms/src/shared/imageSlots.ts`: la usan la proyección, para elegir el archivo, y el panel, para decir la medida ideal y enseñar cómo queda. Si cambia la forma de un hueco en la web, se cambia ahí.

La dirección es `https://<dominio de imágenes>/<mercado>/<nombre>-<identificador>-<ancho>.webp`; la de un recorte lleva su forma antes del ancho (`-3x4-720`). Sustituir el archivo crea otro identificador, así que una caché nunca muestra la imagen anterior. Las imágenes que ya estaban en el CMS se siguen sirviendo desde él hasta que se llevan al servicio ([Operación](OPERACION.md#servicio-de-imágenes)).

## Reseñas de terceros

Reseñas de Google Maps (Places API) y de Tripadvisor (Terra). Las condiciones de uso de las dos fuentes mandan en el diseño; su resumen, con lo que queda por decidir, está en `docs/integraciones/`.

- **CMS:** el componente «Reseñas» guarda solo la fuente, el identificador del lugar y cuántas mostrar.
- **API** (`apps/api/src/modules/reviews`, contrato `packages/contracts/reviews-v1.openapi.json`): `GET /v1/reviews` pide las reseñas a la fuente en el momento y las entrega con una forma común. No las guarda: ni base de datos, ni disco, ni trabajos que las precarguen. Solo atiende a los orígenes de las webs y a los lugares permitidos por configuración, con límite por visitante y tope diario de consultas por fuente. Cada fuente tiene su cliente con tiempo límite, reintentos con espera creciente y cortacircuitos (`src/core/upstream.ts`). Su `robots.txt` cierra la API a los rastreadores.
- **Web:** el servidor no pinta las reseñas. El navegador las pide a la API cuando el recuadro se acerca a la pantalla, así que su texto nunca está en el HTML ni lo ve un buscador (Tripadvisor lo exige). El recuadro lleva la atribución de la fuente y, si la API no responde, no se muestra.

## Libro de reclamaciones

Una página con la plantilla «Libro de reclamaciones» (clave `claims`) muestra, bajo su texto, el formulario de la hoja de reclamación, encabezado con el nombre de la empresa, el RUC y la dirección del sitio. La web la envía a la API (`POST /v1/claims`), que aplica los mismos controles que a las consultas y la guarda en el esquema `claim` de su base de datos:

- **Número correlativo por año** (`2026-000001`), sin saltos ni repeticiones aunque lleguen varias a la vez.
- **Registro permanente**: no existe borrado ni edición, y la limpieza por antigüedad de las consultas no lo toca.
- **Copia al consumidor**: la web muestra la hoja registrada para imprimirla y la API se la envía por correo, con copia oculta a la empresa; si el correo falla, se reintenta.
- **Respuesta del proveedor**: se registra una sola vez desde la vista «Libro de reclamaciones» del panel (solo administradores) y se envía al consumidor.

El contrato está en `packages/contracts/claim-v1.openapi.json`.

## Base de datos

Roles de PostgreSQL (`infrastructure/database/roles.sql`): `cms_owner` ejecuta las migraciones del CMS, `cms_app` es el del CMS en ejecución (lee y escribe datos, no puede cambiar el esquema), `cms_readonly` sirve para respaldos e `inquiry_api` es el de la API, que solo puede conectarse a su base. El esquema solo cambia con migraciones versionadas en `apps/cms/src/migrations`.

## Decisiones

Cada decisión de arquitectura, con su porqué y lo que se aceptó a cambio, está en [`docs/adr/`](adr/README.md).
