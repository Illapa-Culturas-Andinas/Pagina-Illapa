# TER-10: contenido y rutas editoriales

Implementación privada sobre Payload 3.93.0 y PostgreSQL 17. La navegación inglesa propuesta sigue pendiente de TER-16/Marketing. Ningún prefijo comercial es obligatorio. No se modifica `apps/web`, WordPress, DNS ni producción.

## Modelos y relaciones

`tours`, `destinations`, `experiences`, `articles` y `pages` usan `editorialCollection()`, versiones nativas y el mismo servicio TER-9. Cada documento tiene ID nativo estable y sitio inmutable. El contenido no está localizado por campo: un mercado/sitio mantiene documentos y revisiones independientes. La configuración de locales heredada de Media no habilita campos editoriales localizados.

| Colección | Responsabilidad y campos propios |
| --- | --- |
| Tours | Producto estable, duración en días, itinerario con contenido Lexical por etapa, inclusiones/exclusiones, dificultad, FAQ y CTA con referencia/evidencia comercial. No hay precio, disponibilidad, reserva ni inventario inventados |
| Destinations | Información geográfica, padre opcional y relaciones. Autorreferencias/ciclos se rechazan, incluyendo aristas de borrador y publicadas; la política es conservadora durante una reorganización |
| Experiences | Identidad de actividad, contenido original y selección de tours, artículos, destinos y páginas |
| Articles | Tema/intención, autor editorial, tipo guía/pilar/cluster/comparativa, fuentes y fechas de consulta/actualización/revisión. El autor responsable de la revisión es además el actor registrado por TER-9 |
| Pages | Home, institucional, hub comercial o biblioteca. Bloques aprobados `prose` y `selection`; ningún código o componente arbitrario desde el CMS |

Se comparten título, resumen, contenido Lexical, ruta propuesta, decisión de cambio de URL, SEO, referencias documentales de medios, enlaces contextuales y destacados ordenados. Los IDs se referencian sin duplicar documentos. El orden de arrays/selecciones forma parte de la versión aprobada.

**Categories:** no se crea otra taxonomía en esta entrega. La geografía corresponde a Destinations; la actividad a Experiences; los hubs con intención comercial a Pages. Una categoría editorial independiente necesita un caso funcional que no duplique esos conceptos. Ninguna relación/faceta genera automáticamente una URL indexable.

**Medios / TER-11:** `mediaReferences` conserva identificador documental, evidencia de derechos, alt y uso gallery/social para revisión humana. No son uploads aprobados ni una API de acceso al archivo, ni una verificación automática de licencia. Media permanece solo para administradores hasta su contrato de autorización por sitio; los editores no reciben acceso transversal a la medioteca. TER-11 debe definir referencias binariamente verificables, variantes y entrega de imágenes. No se declara esa dependencia terminada.

## Registro de rutas y fuente de verdad

El único pathname editable es `pathname` dentro del snapshot nativo. Se normaliza antes de guardar y forma parte de su SHA-256. `route_claims` es un índice de propiedad derivado por el servicio; no tiene endpoint de escritura ni un segundo formulario de pathname.

`(site_id, pathname)` es clave primaria PostgreSQL para todas las colecciones. Los índices parciales admiten como máximo una ruta publicada y una reserva nueva por propietario/sitio. `/` ocupa la misma clave y requiere Pages/home antes de enviar a revisión. Sitios distintos pueden usar el mismo pathname. El CHECK SQL rechaza rutas fuera del contrato; las validaciones de servidor rechazan además esquemas, codificación `%` de cualquier nivel, query/fragmentos, backslash, controles, traversal y rutas técnicas. El contrato admite ASCII, convierte a minúsculas, `_` a `-`, contrae separadores repetidos y exige barra final. Longitud máxima: 240 caracteres normalizados. Las rutas técnicas incluyen `/admin`, `/api`, `/_next`, `/_vercel`, robots, sitemap y favicon.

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

El subconjunto Lexical admite párrafos, texto, títulos, citas, listas y saltos; rechaza HTML, enlaces externos/embebidos, uploads y estilos arbitrarios. Los enlaces internos se modelan en `contextualLinks` con relaciones autorizadas. El formulario inicial del espacio editorial crea párrafos mediante áreas de texto; no ofrece toda la barra de herramientas Lexical. Editar ese texto recompone párrafos; el servidor puede conservar estructuras compatibles enviadas por el servicio.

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
9. Un error conserva el formulario. **Recargar versión guardada** recupera el último borrador del servidor (descarta cambios locales sin guardar). Un error de versión requiere recargar y volver a revisar. Consulte **Historial de decisiones y rutas** para actores, versiones y fechas.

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

TER-13 debe definir autenticación entre servicios, DTO público/versionado, proyección segura, retirada, caché/invalidation, consumo del snapshot publicado y errores. TER-27 consume `contentType`/`pageKind`, sin concatenar categorías ni hardcodear prefijos. TER-29 implementa canonical absoluto solo con dominio verificado, robots, sitemap, hreflang real y redirecciones autorizadas. TER-16/Royer y Marketing aprueban rutas/intención/oferta; este código no aprueba sus hipótesis.

## Migraciones y operación

`20261120_020446_ter10_content`: esquema generado por Payload para las cinco colecciones, relaciones, bloques/arrays y versiones. `20261120_021000_ter10_routes`: registro derivado, índices, referencias e historial inmutable. Los nombres usan la fecha UTC del generador. Up es aditivo, sin cambios de datos existentes ni concesiones de roles. `push: false` permanece. Down exige la marca desechable ligada al OID/caducidad de TER-8 y elimina datos: nunca es rollback operativo.

Siga [PostgreSQL](../runbooks/POSTGRESQL.md): preflight, respaldo restaurado en clon, revisión del DDL y migrate. No se adopta un esquema legado sin historial. En Docker Desktop use [el runbook local](../../infra/local/cms/README.md); reconstruya CMS tras cambios de dependencias y aplique migraciones antes de abrir el espacio editorial.

Pruebas: instalación congelada, lint/typecheck/build/test; TER-8 REST/Local API y recuperación; TER-9 integración/recuperación; TER-10 `test:content` contra PostgreSQL 17 limpio y servidor real; `test:panel` en Chromium después del fixture TER-10. Las capturas/trazas se guardan en artifacts de CI (datos desechables de ensayo). La cobertura y resultados concretos del HEAD se registran en el PR; no equiparar la existencia de un test con una ejecución exitosa.
