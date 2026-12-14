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
```

## Modelo de contenido

| Concepto | Alcance | Qué es |
| --- | --- | --- |
| **Componente** | Global (código) | Un tipo de bloque del catálogo: portada, texto, cifras, itinerario, preguntas frecuentes… Se declara una vez en `apps/cms/src/content/blocks.ts` y la web lo pinta en `apps/web/src/components/blocks.tsx`. |
| **Plantilla** | Global (CMS) | Lista ordenada de componentes: Home, Tour, Blog… La comparten todos los sitios, para que todos los mercados tengan el mismo diseño. |
| **Página** | Por sitio | Usa una plantilla y guarda **sus** datos de cada componente. Tiene borrador, publicación e historial de versiones. |
| **Categoría** | Por sitio | Agrupa páginas y forma la primera parte de su ruta (`/tours/culturales/…`). |
| **Sitio** | — | Un mercado: idioma, dirección pública, menú, pie y contacto. |

### Cómo se propaga una plantilla

Cada fila de la plantilla (una *ranura*) tiene un identificador estable. Cada bloque de una página recuerda qué ranura ocupa. Al **leer** una página, el CMS ordena sus bloques según el orden vigente de la plantilla (`apps/cms/src/content/composition.ts`):

- **Reordenar** la plantilla cambia todas sus páginas, en todos los sitios, al instante y sin reescribir ninguna.
- **Añadir** un componente lo hace aparecer vacío en todas; la web no muestra componentes sin contenido.
- **Quitar** un componente lo retira de todas.
- Los **datos** son de cada página: un FAQ puede tener 5 preguntas en un tour y 7 en otro; un itinerario, 5 días o 8.

Una página sin plantilla es libre: sus componentes se añaden y ordenan en la propia página.

### Añadir un componente nuevo

1. `packages/contracts/content.ts`: su nombre en `componentTypes` y sus datos en `Component`.
2. `apps/cms/src/content/blocks.ts`: sus campos en el panel (con etiquetas en los tres idiomas).
3. `apps/cms/src/public/project.ts`: qué campos salen al público.
4. `apps/web/src/components/blocks.tsx`: cómo se ve, y su estilo en `globals.css`.
5. `pnpm --filter @illapa/cms migrate:create <nombre>` y `generate:types`.

TypeScript falla en los pasos 2 a 4 si falta alguno: los tres registros exigen todos los tipos del catálogo.

## Despliegue

Cada pieza es un contenedor: `postgres`, `cms`, `api`, una `web` por mercado y `backup`. La web es el mismo código para todos; `SITE_ID` decide qué sitio sirve y el CMS le entrega su idioma, su menú y la dirección de los demás mercados, así que añadir un mercado es crear el sitio en el panel y levantar otro contenedor de la web. En local cada mercado usa un puerto; en producción, un dominio detrás de un proxy con HTTPS.

Los contenedores de la aplicación corren con un usuario sin privilegios, sin capacidades de Linux y sin posibilidad de escalar. PostgreSQL no publica puertos: solo lo alcanzan los servicios de la red interna.

**Caché.** La web reutiliza lo leído del CMS durante `CMS_CACHE_SECONDS`. Cuando se publica o cambia algo, el CMS avisa a cada web (`POST /api/revalidate`, con un secreto compartido) y esta descarta su caché: lo publicado se ve al instante y las visitas no consultan el CMS cada vez. La vista previa nunca se cachea.

**Respaldos.** El contenedor `backup` guarda periódicamente las dos bases y las imágenes; `verify-restore.sh` ensaya la restauración en una base temporal.

## Seguridad

- La API del panel no entrega nada sin sesión; el público solo recibe la proyección de `/api/public`.
- La sesión por cookie solo se acepta desde el origen del propio panel; con HTTPS la cookie es segura.
- Contraseñas de 12 caracteres o más y bloqueo tras 5 intentos fallidos.
- La biblioteca no admite SVG, y los archivos subidos se sirven con una política que impide ejecutar nada.
- El panel no se puede enmarcar; la web solo carga recursos de su CMS, su API y los proveedores de mapa y vídeo, y solo el CMS puede enmarcar la vista previa.
- `pnpm audit --prod` forma parte de las comprobaciones; las dependencias transitivas con avisos se fijan en `pnpm-workspace.yaml`.

## Roles y permisos

Solo dos roles (`apps/cms/src/access/roles.ts`):

| | Administrador global | Editor |
| --- | --- | --- |
| Sitios | Todos | Los que tenga asignados |
| Páginas, categorías, imágenes | Crear, editar, publicar | Crear, editar, publicar en sus sitios |
| Plantillas | Crear, editar, eliminar | Editar (reordenar) |
| Menú, pie y contacto del sitio | Sí | En sus sitios |
| Usuarios, sitios nuevos, actividad | Sí | No |

**Políticas de publicación.** Cada sitio puede exigir aprobación: el editor marca su página como «Lista para revisar» y solo un administrador la publica (también si la programa). En **Políticas**, el administrador decide si los editores pueden reordenar las plantillas, que afectan a todos los mercados.

Los permisos se comprueban en el servidor en cada operación (panel, REST y API local). El **sitio activo** del selector es una preferencia del navegador: filtra los listados y decide dónde se crea, pero nunca amplía permisos. El panel se muestra en el idioma del sitio activo.

Cada inicio de sesión, alta, edición, publicación y baja queda en un registro de actividad que nadie puede escribir ni alterar por la API; el administrador lo ve bajo la tabla de usuarios y en la ficha de cada cuenta.

## Lectura pública

Cuatro operaciones GET (`apps/cms/src/public`), descritas en `packages/contracts/openapi.json`:

- `/api/public/site?site=` — identidad, menú, pie y contacto.
- `/api/public/page?site=&path=` — página publicada con sus componentes ya ordenados. Para la ruta de una categoría sin página propia, el listado de sus páginas.
- `/api/public/preview?id=&token=` — borrador guardado; exige el enlace firmado (HMAC con caducidad) que genera el CMS.
- `/api/public/paths?site=` — rutas publicadas, para el sitemap.

Si una página cambió de ruta, la respuesta 404 de `page` indica la ruta nueva (`redirect`) y la web responde con una redirección permanente.

La proyección (`project.ts`) es una lista cerrada de campos: nada que no esté ahí sale del CMS. El texto enriquecido se reduce a nodos seguros; la web nunca recibe HTML.

## Vista previa

El editor ve su borrador renderizado por la web real, dentro del panel. El CMS abre `<web>/preview/<sitio>/?id=…&token=…`; la web reenvía el enlace al CMS, que valida la firma, y se vuelve a pintar cada vez que el borrador se guarda. La web no guarda secretos ni cookies, y responde con `noindex`, `no-store` y `frame-ancestors` limitado al CMS.

## Idiomas, copias y SEO

- **Copiar a otro sitio.** Desde una página, «Copiar a otro sitio» crea un borrador con el mismo contenido en otro mercado, listo para traducir. Las dos quedan enlazadas (`translationKey`): la web las declara como la misma página en distinto idioma (`hreflang`).
- **Imágenes.** La biblioteca es común; cada imagen puede tener un texto alternativo por idioma y cada sitio usa el suyo.
- **Redirecciones.** Al publicar una página cuya ruta cambió, la antigua queda redirigida a la nueva (colección Redirecciones; también se pueden añadir a mano).
- **Publicación programada.** Una página se puede programar; el servidor del CMS revisa cada minuto si hay algo por publicar.
- **SEO técnico en la web.** Canónica y `hreflang` por página, datos estructurados (migas, viaje con precio, artículo, preguntas frecuentes) generados del contenido, y `/sitemap.xml` con las rutas que entrega el CMS.

## Consultas

El formulario de contacto de la web envía la consulta a la API (`POST /v1/inquiries`), que la valida, limita el abuso y la guarda en **su propia base de datos** (`illapa_api`), separada de la del CMS. El CMS no accede a esa base: la vista «Consultas» del panel (solo administradores) las lee de la API con un token compartido (`INQUIRY_ADMIN_TOKEN`). Si la API no responde, el formulario conserva lo escrito y ofrece WhatsApp. Con `INQUIRY_NOTIFY_TO`, cada consulta se envía además por correo a ventas (con «Responder a» apuntando a la persona); si el correo falla, la cola de entrega lo reintenta.

## Base de datos

Roles de PostgreSQL (`infrastructure/database/roles.sql`): `illapa_owner` ejecuta las migraciones del CMS, `illapa_app` es el del CMS en ejecución (lee y escribe datos, no puede cambiar el esquema), `illapa_readonly` sirve para respaldos e `illapa_api` es el de la API, que solo puede conectarse a su base. El esquema solo cambia con migraciones versionadas en `apps/cms/src/migrations`.

## Decisiones

- **Payload nativo.** El CMS usa las piezas propias de Payload —colecciones, bloques, borradores y versiones, control de acceso, vista previa, traducciones— en lugar de un motor editorial propio. Menos código que mantener y un panel que cualquier persona con experiencia en Payload reconoce.
- **Plantillas resueltas al leer.** Guardar el orden en un solo sitio (la plantilla) evita reescribir cientos de páginas y hace imposible que queden desfasadas.
- **Un sitio por mercado, no campos traducidos.** Cada mercado tiene sus propias páginas, rutas y calendario de publicación; comparten diseño (plantillas y componentes), no contenido.
- **HTML nativo en la web.** Menú (`popover`), preguntas frecuentes (`<details name>`) y contacto (formulario a WhatsApp) funcionan sin JavaScript de cliente.
