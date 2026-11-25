# Extensiones editoriales privadas

Registre una coleccion en `createCMSConfig()` con `editorialCollection({ slug, fields })`.
El registro crea versiones y borradores nativos, lectura restringida a membresias del sitio y escrituras exclusivamente por `/editorial`. Una extension nueva no recibe rutas ni contratos publicos por defecto. El registro del servidor la incorpora al espacio editorial mediante `workspace: { label }`; `enabled: false` permite excluirla. `travel-resources` en `test/editorial.config.ts` ejercita ese comportamiento en una base desechable.

El contrato admite texto, area de texto, checkbox, numero entero, numero decimal finito con `custom: { illapaDecimal: true }`, fecha, seleccion, relacion, Lexical, grupo, array y bloques. La validacion recursiva rechaza localizacion por campo, JSON libre, uploads y tipos no admitidos. Cada relacion editorial debe referir a un documento del mismo `siteId`. Para reutilizar campos o bloques, use funciones que devuelvan objetos nuevos; `proseBlock()` y `selectionBlock()` son ejemplos.

El workspace descubre automaticamente la extension registrada, sus campos, bloques y relaciones desde la configuracion confiable del servidor; `workspace.enabled: false` la oculta. Persistir campos nuevos, registrar rutas o habilitar una proyeccion publica exige contratos y migraciones Payload/PostgreSQL revisados. En la configuración productiva, `routable: true` se declara para las cinco colecciones existentes y `route_claims` limita los slugs mediante un CHECK SQL. La extension privada no puede asumir una URL publica. Un cambio de esquema se genera y prueba contra una base desechable; nunca se ejecuta `push` o `migrate` sobre datos persistentes como parte de este registro.

## Prueba desechable travel-resources

La definición en `apps/cms/test/editorial.config.ts` registra título, categoría y etiqueta con las fábricas de `src/collections/content/fieldGroups.ts` y una sección de prosa de `src/collections/content/blocks.ts`. La instalación SQL en `apps/cms/test/fixture-schema.ts` agrega las tablas privadas y sus versiones después de aplicar las migraciones existentes a la base de integración. La configuración de producción conserva su catálogo.

`test/editorial.integration.ts` cubre REST, Local API, membresías, versiones, revisión, concurrencia y publicación privada. `test/panel/travel-resources.spec.ts` crea una categoria y un recurso desde el workspace, asocia una imagen gobernada, guarda y edita el borrador, envia a revision, aprueba y publica con cuentas separadas, comprueba historial y aislamiento entre sitios. Tambien verifica la lista nativa y la lectura de un borrador.

La prueba privada sigue siendo el valor predeterminado. Para la prueba
pública desechable, `test/editorial.config.ts` habilita el registro de
`test/travel-resources.ts` con `CMS_TEST_PUBLIC_TRAVEL_RESOURCES=1`.
El registro de servidor combina `routable: true` con la proyección cerrada
de `test/travel-resources-public.ts`. Para cambiar la prueba, edite esos
archivos, la migración `test/travel-resources-route-migration.ts` y los
casos `test/travel-resources-public.integration.ts`. La prueba usa la
base `illapa_editorial_test`. La reversión exige que no haya rutas,
eventos ni documentos con evidencia de ruta de la extensión.

El lector verifica la propiedad de la ruta, el sitio y el hash de la
versión nativa aprobada. La proyección de prueba solo incluye etiquetas
publicadas del mismo sitio, prosa y título y alt de una imagen vigente.
El DTO propone etiquetas de texto y emite `noindex`. Su aceptación por
Royer sigue pendiente. La prueba integrada publica un bloque nativo
ajeno a la proyección y verifica el 503 en REST y Local API. El contrato
productivo v1 mantiene sus cinco modelos y la configuración productiva
conserva su catálogo.

La prueba privada incluye `governedImageBlock()` de `src/collections/content/blocks.ts`. El bloque usa una relación Payload real a `media`, con FK en `test/fixture-schema.ts`; no acepta PDF como imagen. `test/editorial.integration.ts` comprueba borrador con medio pendiente, rechazo de otro sitio y de medio retirado tras aprobar, publicación con imagen vigente y denegación de escrituras nativas REST/Local. No hay bloque público ni renderer web para esta prueba.

Las cinco colecciones de contenido usan `mediaReferences.asset`, una relación gobernada en `src/collections/content/fieldGroups.ts` y la migración incremental de #10. `src/editorial/content.ts` valida las relaciones contra `available_media`, que excluye retiradas; el workflow vuelve a exigir publicación vigente en submit, approve y publish. El panel solo ofrece medios del sitio que siguen disponibles. `content_links` conserva referencias entre recursos editoriales; las relaciones Media viven en las tablas nativas de Payload y sus versiones, porque su FK apunta exclusivamente a `editorial_resources`.

Para ampliar una colección o un bloque, modifique su fábrica de campos, una migración incremental si cambia el esquema persistido, la proyección autorizada y pruebas REST/Local/PostgreSQL. `src/media/projection.ts` consulta el estado efectivo antes de dar URLs privadas. PDF sigue con descarga autenticada; esta entrega no expone API pública ni garantiza revocación de caché de consumidores futuros.

## Ajustes privados por sitio

`site-settings` es una colección editorial por sitio. Cada sitio puede crear un documento y revisarlo mediante el workspace y el workflow existente. Las listas de navegación conservan el orden y solo admiten referencias publicadas del mismo sitio. Contacto, nombre de marca e intención SEO permanecen en el snapshot editorial. El candidato expone **únicamente** `title`, `tagline`, `mainNavigation` y `footerNavigation` en `GET /public/v1/settings`; contacto y SEO no tienen proyección pública. La configuración no activa rutas, indexación ni despliegues.

Set `publishedReferencesOnly: true` when references must target published content even in drafts, as site navigation does. Set `publishedReferencesOnPublish: true` when drafts may refer to unpublished content but publication must wait for its targets. Both policies are registered by server configuration; callers cannot supply them to editorial commands. Private extensions default to same-site reference checks without route claims.

La extensión pública del fixture es una autorización explícita de lectura por ruta, no un registro automático de listados, navegación, taxonomías ni bloques productivos. La API productiva mantiene una lista cerrada de cinco modelos y tres bloques de Pages. Añadir un modelo público exige proyectar y validar el DTO, revisar el CHECK de `route_claims`, versionar la migración y probar aislamiento, medios y errores. Los tipos y grupos de campos se registran mediante código confiable y migraciones; el panel actual **no** permite crear esquemas arbitrarios.
