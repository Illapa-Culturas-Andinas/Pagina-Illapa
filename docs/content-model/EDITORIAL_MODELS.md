# TER-10: contenido y rutas editoriales

> Estado documental: las secciones TER-10 y PR #9 de este archivo son historicas. El candidato `agent/illapa-cms-release-candidate` agrega `categories`, `tags`, medios, site-settings y lectura publica por ruta; no esta integrado en `main`. Las categorias y etiquetas son clasificaciones independientes, no destinos ni experiencias; su landing publica y la intencion de indexacion requieren decision con TER-24/Royer.

Implementación privada sobre Payload 3.93.0 y PostgreSQL 17. La navegación inglesa propuesta sigue pendiente de TER-16/Marketing. Ningún prefijo comercial es obligatorio. No se modifica `apps/web`, WordPress, DNS ni producción.

## Modelos y relaciones

> **Revisión TER-37/38 (ADR-007).** Los datos especializados de Tours, Destinations, Experiences y Articles se administran ahora como perfiles `tour`, `destination`, `experience` y `article` de Páginas, con las mismas claves ([UNIFIED_PAGES.md §1.1](UNIFIED_PAGES.md)). El contenido existente se migra por sitio con la operación del [runbook de migración](../runbooks/LEGACY_CONTENT_MIGRATION.md); después, las colecciones anteriores de ese sitio son de solo lectura y v1 las sirve mediante la proyección de compatibilidad. La tabla siguiente describe el modelo anterior.

`tours`, `destinations`, `experiences`, `articles` y `pages` usan `editorialCollection()`, versiones nativas y el mismo servicio TER-9. Cada documento tiene ID nativo estable y sitio inmutable. El contenido no está localizado por campo: un mercado/sitio mantiene documentos y revisiones independientes. La configuración de locales heredada de Media no habilita campos editoriales localizados.

| Colección | Responsabilidad y campos propios |
| --- | --- |
| Tours | Producto estable, duración en días, itinerario con contenido Lexical por etapa, inclusiones/exclusiones, dificultad, FAQ y CTA con referencia/evidencia comercial. No hay precio, disponibilidad, reserva ni inventario inventados |
| Destinations | Información geográfica, padre opcional y relaciones. Autorreferencias/ciclos se rechazan, incluyendo aristas de borrador y publicadas; la política es conservadora durante una reorganización |
| Experiences | Identidad de actividad, contenido original y selección de tours, artículos, destinos y páginas |
| Articles | Tema/intención, autor editorial, tipo guía/pilar/cluster/comparativa, fuentes y fechas de consulta/actualización/revisión. El autor responsable de la revisión es además el actor registrado por TER-9 |
| Pages | Home, institucional, hub comercial o biblioteca. Bloques aprobados `prose` y `selection`; ningún código o componente arbitrario desde el CMS |

Se comparten título, resumen, contenido Lexical, ruta propuesta, decisión de cambio de URL, SEO, referencias documentales de medios, enlaces contextuales y destacados ordenados. Los IDs se referencian sin duplicar documentos. El orden de arrays/selecciones forma parte de la versión aprobada.

**Categorías y etiquetas:** las dos taxonomías privadas clasifican contenido del sitio. El panel permite administrar términos jerárquicos y asignarlos sin generar una URL ni incorporar campos SEO. La geografía, las actividades y los hubs comerciales conservan sus propias colecciones.

**Medios.** Las cinco colecciones relacionan cada uso con una revisión publicada de su sitio. Consulte el [manual de medios, recuperación y propuesta TER-13](MEDIA.md).

Las extensiones declarativas pueden registrar campos `checkbox` y `number` decimal finito con `custom: { illapaDecimal: true }`; los numeros existentes `durationDays` y `sortOrder` siguen siendo enteros. La validacion recursiva se aplica a borradores y snapshots completos. Para introducir nuevos campos en una coleccion persistida, revisar primero la migracion de tablas de documentos y versiones en un clon de la base; no usar `push` para adoptar el esquema.

## Registro de rutas y fuente de verdad

El único pathname editable es `pathname` dentro del snapshot nativo. Se normaliza antes de guardar y forma parte de su SHA-256. `route_claims` es un índice de propiedad derivado por el servicio; no tiene endpoint de escritura ni un segundo formulario de pathname.

`(site_id, pathname)` es clave primaria PostgreSQL para todas las colecciones. Los índices parciales admiten como máximo una ruta publicada y una reserva nueva por propietario/sitio. `/` ocupa la misma clave y requiere Pages/home; a su vez, Pages/home exige exactamente `/` al guardar, enviar y publicar. El resolver rechaza portadas legadas incoherentes hasta su corrección revisada, sin reescribir datos históricos. Sitios distintos pueden usar el mismo pathname. El CHECK SQL rechaza rutas fuera del contrato; las validaciones de servidor rechazan además esquemas, codificación `%` de cualquier nivel, query/fragmentos, backslash, controles, traversal y rutas técnicas. El contrato admite ASCII, convierte a minúsculas, `_` a `-`, contrae separadores repetidos y exige barra final. Longitud máxima: 240 caracteres normalizados. Las rutas técnicas incluyen `/admin`, `/api`, `/_next`, `/_vercel`, robots, sitemap y favicon.

Estados del registro:

- `reserved`: borrador con propuesta nueva; impide que otra entidad la reserve.
- `published`: única ruta canónica efectiva del propietario.
- `previous`: URL anterior retenida para impedir apropiación/alias accidental; no resuelve a contenido público ni activa una redirección.

Editar libera la reserva anterior que nunca se publicó, conservando su snapshot y evento editorial. Las rutas anteriores publicadas quedan retenidas; su liberación/redirección requiere un contrato posterior TER-13/29. Reutilizar una ruta histórica por el mismo propietario puede volver a publicarla mediante una revisión nueva; otro propietario no puede apropiársela.

`route_events` conserva old/new pathname, versión aprobada, sitio, propietario, actor publicador, revisor, motivo, decisión, nota y fecha UTC. Su trigger rechaza UPDATE/DELETE. El autor se obtiene de `editorial_revisions` por la FK de versión. Todas las propuestas, incluidas las que no llegaron a publicarse, permanecen en versiones nativas + `editorial_events`. No se generan 301 de WordPress ni redirecciones públicas.

## Integridad editorial

El servicio mantiene preautenticación, lectura del usuario vigente, guard PostgreSQL de autoridad, rol por sitio, bloqueo de recurso, ciclo de vida de Sites, separación autor/revisor y revalidación del revisor al publicar. El administrador global no obtiene roles editoriales implícitos. La capacidad de escritura sigue en un WeakSet privado asociado al request, sin argumentos privilegiados controlados por el cliente. REST y Local API usan el mismo servicio; los writes nativos, restore y delete siguen bloqueados incluso con `overrideAccess: true`.

El contrato de campos se revisa recursivamente. Admite text/textarea/number/date/select/relationship/richText/group/array/blocks; rechaza localización, JSON arbitrario, joins, uploads y estructuras UI dentro del contenido. La representación canónica ordena claves de objetos y conserva el orden de arrays/Lexical. Las relaciones se almacenan con IDs sin población. Cambiar un itinerario, FAQ, pathname, bloque, SEO o relación exige una nueva revisión y aprobación exacta.

Los IDs físicos de filas de arrays/bloques procedentes del cliente se descartan antes de guardar borradores; Payload genera nuevas identidades de fila. Una solicitud no puede seleccionar una fila de otro documento/sitio. Publicar utiliza los IDs del snapshot aprobado, sin sanear ni sustituir ese snapshot. La identidad estable del contenido sigue siendo la del documento, no la fila del itinerario.

El editor conserva el JSON Lexical completo: no convierte a texto ni reconstruye todos los nodos como párrafos. Reutiliza LexicalComposer, RichTextPlugin, HistoryPlugin, ListPlugin y los nodos oficiales de las dependencias fijadas de Payload 3.93.0. Una barra acotada ofrece párrafo, H2/H3, listas, cita, negrita, énfasis y deshacer/rehacer. Se conservan los H1/H4/H5/H6 existentes, sin ofrecerlos como opción nueva de plantilla. La vista del editor muestra la estructura semántica antes de enviar a revisión; no pretende simular la plantilla pública pendiente de TER-27.

Los enlaces inline usan el LinkNode nativo de Payload, versión 3: `fields: { linkType: 'internal', newTab: false, doc: { relationTo, value: ID } }`. Seleccione texto de un párrafo, elija un destino del sitio y pulse **Aplicar enlace**; para cambiarlo elija otro destino con el texto del enlace seleccionado. **Quitar enlace** conserva su texto/formato. La búsqueda superior amplía los destinos disponibles sin reemplazar el borrador. No hay URLs externas en el cuerpo: los enlaces externos requieren una política posterior explícita. Las URLs de fuentes de Articles siguen siendo metadatos HTTP(S) revisados, sin convertirse automáticamente en enlaces inline.

`src/editorial/lexical.ts` valida gramática padre/hijo, tipos, versiones, formatos, profundidad, cantidad de nodos y referencias primitivas. Rechaza HTML, CSS, uploads, links externos, esquemas peligrosos y documentos poblados del cliente. Extrae las referencias inline para el mismo control de sitio y el mismo índice draft/published que las relaciones ordinarias. La estructura completa y sus destinos forman parte de la huella TER-9.

**Decisión del adaptador:** se inspeccionaron `RichTextField` y `RenderLexical` instalados. `RenderLexical` es experimental en 3.93.0; el campo nativo depende del estado del formulario de Payload y difiere sus actualizaciones mediante `useRunDeprioritized`. Para conservar las escrituras TER-9 y capturar el borrador completo antes de guardar/salir se usa un adaptador acotado sobre los plugins y nodos oficiales, sin introducir otro motor, parser HTML, versión de Lexical ni dependencia. El selector se alimenta exclusivamente del workspace autorizado del sitio. Los formularios nativos de Payload permanecen de consulta: reutilizar su guardado no puede sustituir TER-9.

Las relaciones deben existir en el mismo sitio y se validan bajo el guard. Publicar requiere que sus destinos tengan ruta publicada; prepare primero destinos y experiencias, luego tours/artículos y finalmente hubs. Las relaciones circulares de descubrimiento pueden añadirse en revisiones posteriores una vez publicadas las piezas; los ciclos de jerarquía geográfica nunca se permiten. No hay borrado editorial: retirar una relación publica una revisión nueva, preservando la relación pública anterior hasta entonces.

`content_links` indexa por separado referencias de borrador y publicadas. Permite identificar los contenidos potencialmente afectados por un cambio de URL. Los enlaces por identidad no se rompen al renombrar; no se admiten URLs internas arbitrarias dentro de Lexical. Los enlaces escritos en texto libre, código frontend o fuentes externas necesitan auditoría humana/TER-29. La nota de impacto es obligatoria para cambiar una URL publicada, aun cuando el índice no muestre referencias.

Una publicación modifica ruta, referencias publicadas, snapshot Payload, estado y auditoría en **una transacción**. El guard serializa publicaciones con revocaciones y propuestas concurrentes; la clave/índices PostgreSQL impiden apropiaciones concurrentes aun fuera de la validación JavaScript. Si falla Payload después del cambio del registro, todo revierte.

## Manual para SEO y contenido

1. Inicie sesión en `/admin`. Abra el menú y **Espacio editorial**. Seleccione sitio y tipo de contenido. Solo aparecen sitios con membresía vigente; el estado del sitio y sus roles están visibles.
2. Seleccione **Nuevo borrador**, introduzca título, resumen, contenido y ruta relativa. La comprobación de ruta muestra normalización/conflicto y tipo propietario del mismo sitio. No se inventa un dominio aprobado.
3. Complete SEO title, description, intención de indexación, tema/mercado/revisión. No existe campo para inventar canonical absoluto; este se derivará de la ruta publicada y dominio verificado en TER-13/29.
4. Complete los campos propios: Tours usa producto/duración/etapas/FAQ; Destinations información geográfica/padre; Experiences actividad; Articles autor/tipo/fuentes; Pages pageKind/bloques.
5. Seleccione destinos, experiencias, tours, artículos o páginas existentes del sitio. Use **Añadir** y **Subir** para arrays/destacados. Los hubs muestran la misma ficha, no una copia del tour.
6. **Guardar borrador** conserva contenido incompleto recuperable; **Enviar a revisión** exige los campos obligatorios y relaciones válidas. Los cambios sin guardar no pueden enviarse/aprobarse/publicarse.
7. Un revisor distinto del autor abre el documento, consulta los campos guardados y **Aprueba versión** o **Rechaza versión**. Un publicador con membresía del mismo sitio publica únicamente esa revisión aprobada, si el sitio está active y el revisor conserva sus permisos.
8. Para cambiar una URL publicada, edite la ruta y complete motivo, decisión `replace` o `redirect-proposal` y nota de impacto. Consulte **Enlaces potencialmente afectados**. Guarde, envíe a revisión y publique con los roles correspondientes. La URL vigente permanece visible e intacta hasta ese último paso. `redirect-proposal` registra una propuesta, sin activar una redirección.
9. Un error conserva el formulario. **Recargar versión guardada** exige una decisión si hay cambios locales: continuar editando, guardar y continuar, o descartar y continuar. Un error de versión requiere recargar y volver a revisar. Consulte **Historial de decisiones y rutas** para actores, versiones y fechas.

### Trabajo sin guardar

Se compara una representación determinista del formulario guardado con el árbol editado completo; se ignora el orden de claves, conservando el orden de listas y bloques. Cambiar sitio, tipo, documento, página de resultados o recargar el servidor abre un diálogo modal nativo con foco y Escape, y opciones **Continuar editando**, **Guardar y continuar** y **Descartar y continuar**. Los enlaces del panel y Atrás reciben protección. Guardar y continuar solo prosigue tras confirmar la escritura y leer su resultado. Durante una operación no se permiten comandos concurrentes ni sustituciones del formulario.

Las cargas de selección usan AbortController y una generación; las respuestas antiguas no se aplican. Las consultas de relaciones tienen su propia secuencia y nunca cargan el formulario. Los errores conservan cambios y dirty; si el POST fue confirmado pero falla el GET, se conserva la identidad/versión reconocida para reintentar mediante edit sin duplicar create. Si la respuesta del POST se pierde antes de reconocerla, no se promete idempotencia de red: consulte la lista/recargue deliberadamente antes de recrear.

La recarga, cierre de pestaña y salida del navegador usan `beforeunload`; Chromium muestra su confirmación genérica tras interacción. El navegador decide el texto y no garantiza avisos ante cierre del proceso, fallo del sistema o ciertas salidas móviles. No existe recuperación persistente automática ni autosave: guarde periódicamente. Abrir un enlace en otra pestaña no descarta el borrador actual.

Los formularios nativos de colecciones son de consulta: las operaciones editoriales se realizan en el espacio editorial. Los sitios draft permiten preparar/revisar; active permite publicar privadamente; archived congela todas las acciones de escritura y conserva lectura con membresía.

## Ejemplos de desarrollo, sin oferta comercial aprobada

1. Destinations: título **Cusco**, información geográfica verificada como fixture, ruta `/destinations/cusco/`, SEO noindex. Publicar mediante revisor/publicador.
2. Experiences: **Trekking**, identidad `trekking-fixture`, introducción propia, ruta `/experiences/trekking/`, noindex. Publicar.
3. Tours: **Salkantay fixture**, producto `salkantay-development-fixture`, cinco días como dato de ensayo, itinerario/FAQ marcados de desarrollo, ruta libre `/peru-tours/salkantay-fixture/`. Seleccionar Cusco y Trekking ya publicados. No añadir precios/disponibilidad/reservas.
4. Pages: **Cusco Tours fixture**, pageKind commercial-hub, introducción original y bloque selection con el ID de ese tour. Puede usar `/cusco-tours/` si está libre. Otro hub o la experiencia pueden seleccionar exactamente el mismo tour; no crear una segunda ficha.

`test/content.integration.ts` conserva fixtures ejecutables de los cinco modelos; nunca se siembran en producción automáticamente.

## Handoff TER-13 / TER-27 / TER-29

`src/routing/resolve.ts` exporta un resolver **interno y autenticado**, sin endpoint público. Entrada `(req, siteId, pathname)`, respuesta tipada:

```ts
type PublishedRoute = {
  siteId: string
  pathname: string
  contentType: 'tours' | 'destinations' | 'experiences' | 'articles' | 'pages'
  contentId: string
  approvedVersion: string
  state: 'published'
  pageKind?: string
  breadcrumbs: { pathname: string; title: string }[]
}
```

Devuelve null para recursos/sitios inaccesibles, no publicados o inactivos. Usa una transacción privada con guard y lectura publicada, conservando la generación de ruta/contenido. Los breadcrumbs solo incluyen ancestros de pathname que realmente tienen contenido publicado, sin inventar hubs desde prefijos. Destinations usa preferentemente su jerarquía geográfica publicada y las rutas aprobadas de sus padres; esta relación no cambia URLs automáticamente ni genera otra canonical.

TER-13 debe convertir cada `link.fields.doc` por identidad y sitio a la ruta publicada vigente del destino, escapando texto/atributos y sin usar URLs proporcionadas por el cliente. Un destino sin ruta publicada no genera href; no se debe incluir un enlace a un borrador ni usar overrideAccess como atajo. El contrato debe definir el tratamiento de destinos retirados, sin crear aliases ni redirecciones implícitas. TER-13 debe definir autenticación entre servicios, DTO público/versionado, proyección segura, retirada, caché/invalidation, consumo del snapshot publicado y errores. TER-27 consume `contentType`/`pageKind`, sin concatenar categorías ni hardcodear prefijos. TER-29 implementa canonical absoluto solo con dominio verificado, robots, sitemap, hreflang real y redirecciones autorizadas. TER-16/Royer y Marketing aprueban rutas/intención/oferta; este código no aprueba sus hipótesis.

## Migraciones y operación

`20261120_020446_ter10_content`: esquema generado por Payload para las cinco colecciones, relaciones, bloques/arrays y versiones. `20261120_021000_ter10_routes`: registro derivado, índices, referencias e historial inmutable. Estas dos migraciones originales son aditivas. `20261120_200000_ter10_integrity` reemplaza el CHECK de evidencia mediante preflight transaccional: conserva datos/roles y puede bloquearse ante un historial incompatible. Las migraciones originales no se reescriben; `push: false` permanece. Los down exigen la marca desechable ligada al OID/caducidad de TER-8. El down incremental conserva datos pero restaura la política débil anterior; los down originales eliminan esquema/datos. Ninguno es rollback operativo de producción.

Siga [PostgreSQL](../runbooks/POSTGRESQL.md): preflight, respaldo restaurado en clon, revisión del DDL y migrate. No se adopta un esquema legado sin historial. En Docker Desktop use [el runbook local](../../infra/local/cms/README.md); reconstruya CMS tras cambios de dependencias y aplique migraciones antes de abrir el espacio editorial.

Pruebas: instalación congelada, lint/typecheck/build/test; TER-8 REST/Local API y recuperación; TER-9 integración/recuperación; TER-10 `test:content` contra PostgreSQL 17 limpio y servidor real; `test:panel` en Chromium después del fixture TER-10. Las capturas/trazas se guardan en artifacts de CI (datos desechables de ensayo). La cobertura y resultados concretos del HEAD se registran en el PR; no equiparar la existencia de un test con una ejecución exitosa.


## Corrección de auditoría del PR #9

Los links Lexical se guardan en JSONB existente y `content_links` ya admite sus referencias. El seguimiento B1 agrega `20261120_200000_ter10_integrity` para reemplazar el CHECK de evidencia de cambios de URL sin modificar migraciones aplicadas ni eventos existentes; consulte el [runbook](../runbooks/ROUTE_EVIDENCE_MIGRATION.md). Los CHECK e índices originales respaldan la unicidad de raíz/rutas; la equivalencia pageKind/pathname se valida en el servicio editorial y en la resolución privada. Antes de desplegar en una base existente, inventaríe `pages` con `page_kind='home'` y `pathname IS DISTINCT FROM '/'`, o con `/` y otro tipo; corríjalas mediante nueva revisión independiente. No se alteran snapshots ya aprobados ni se corrigen datos en silencio. La reserva SQL devuelve el propietario y falla explícitamente si otra transacción ganó la clave. El workspace recupera el documento seleccionado aunque haya cambiado de página por actualizaciones concurrentes.

Royer debe validar TourPage, ArticlePage, DestinationPage y CategoryPage/hubs. Categories y Tags existen en el candidato; la URL de CategoryPage y el tratamiento de enlaces aun requieren decision comercial. TER-10 historico permanece Done, mientras el nuevo alcance se sigue en TER-37/38; no se cambian tareas de Royer.


## Seguimiento B1/B2 del PR #9

Los cambios reales de URL exigen evidencia no nula y no vacia a nivel SQL. La migracion incremental prevalida el historial bajo bloqueo y falla con instrucciones si detecta incompatibilidades; nunca inventa evidencia ni desactiva inmutabilidad. Primera publicacion y pathname sin cambio conservan sus campos opcionales.

Una seleccion con `items: []`, o un array/bloque obligatorio vacio, puede conservarse como borrador incompleto pero no enviarse, aprobarse ni publicarse. El rechazo conserva version/datos y la publicacion anterior. Completar las relaciones genera otra version que requiere revision independiente. Las relaciones opcionales admiten arrays vacios; estructuras presentes malformadas e IDs invalidos se rechazan tambien en borradores. [Migracion, recuperacion y pruebas](../runbooks/ROUTE_EVIDENCE_MIGRATION.md).
