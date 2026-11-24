# Extensiones editoriales privadas

Registre una coleccion en `createCMSConfig()` con `editorialCollection({ slug, fields })`.
El registro crea versiones y borradores nativos, lectura restringida a membresias del sitio y escrituras exclusivamente por `/editorial`. Una extension nueva no recibe rutas por defecto ni aparece automaticamente en el espacio editorial o contratos publicos. `travel-resources` en `test/editorial.config.ts` ejercita ese comportamiento en una base desechable.

El contrato admite texto, area de texto, numero, fecha, seleccion, relacion, Lexical, grupo, array y bloques. La validacion recursiva rechaza localizacion por campo, JSON libre, uploads y tipos no admitidos. Cada relacion editorial debe referir a un documento del mismo `siteId`. Para reutilizar campos o bloques, use funciones que devuelvan objetos nuevos; `proseBlock()` y `selectionBlock()` son ejemplos.

Integrar una extension al panel, referencias o rutas exige un contrato y una migracion Payload/PostgreSQL revisados. `routable: true` solo se declara hoy para las cinco colecciones existentes: `route_claims` restringe los slugs mediante un CHECK SQL. La extension privada no puede asumir una URL publica. Un cambio de esquema se genera y prueba contra una base desechable; nunca se ejecuta `push` o `migrate` sobre datos persistentes como parte de este registro.

## Prueba desechable travel-resources

La definición en `apps/cms/test/editorial.config.ts` registra título, categoría y etiqueta con las fábricas de `src/collections/content/fieldGroups.ts` y una sección de prosa de `src/collections/content/blocks.ts`. La instalación SQL en `apps/cms/test/fixture-schema.ts` agrega las tablas privadas y sus versiones después de aplicar las migraciones existentes a la base de integración. La configuración de producción conserva su catálogo.

`test/editorial.integration.ts` cubre REST, Local API, membresías, versiones, revisión, concurrencia y publicación privada. `test/panel/travel-resources.spec.ts` verifica la lista nativa y la lectura de un borrador con taxonomías y bloque. La autoría en el espacio editorial personalizado requiere integrar y revisar sus formularios.

No existe proyección pública para `travel-resources`. Habilitarla requiere derivar el opt-in de configuración confiable del servidor y revisar el resolver, la restricción SQL, la política de publicación y SEO y las pruebas de denegación con políticas fabricadas.

El lector v1 verifica el hash con los mismos nombres de campos registrados
por la colección editorial. La proyección v1 y `routable: true` siguen
siendo requisitos independientes para leer una versión nativa. La prueba
`test/combined.integration.ts` comprueba una página publicada y el 404
para un recurso privado publicado.

Para una prueba pública desechable de `travel-resources` quedan pendientes
dos cambios de contrato. PostgreSQL debe admitir el slug mediante una
migración incremental de `route_claims_collection_check`, con reversión
verificada sobre la base de pruebas. Un punto de composición independiente
debe asociar ese slug a un DTO versionado y validado en ejecución. Agregarlo
a la unión existente cambiaría el contrato de cinco modelos que consumen
los clientes v1. La aceptación del DTO por Royer queda pendiente, incluida
la representación pública de categorías y etiquetas privadas. La prueba
positiva REST y Local API, el rechazo de bloques desconocidos y el 404
tras retirar una imagen deben cubrir el nuevo DTO cuando se habilite.

La prueba privada incluye `governedImageBlock()` de `src/collections/content/blocks.ts`. El bloque usa una relación Payload real a `media`, con FK en `test/fixture-schema.ts`; no acepta PDF como imagen. `test/editorial.integration.ts` comprueba borrador con medio pendiente, rechazo de otro sitio y de medio retirado tras aprobar, publicación con imagen vigente y denegación de escrituras nativas REST/Local. No hay bloque público ni renderer web para esta prueba.

Las cinco colecciones de contenido usan `mediaReferences.asset`, una relación gobernada en `src/collections/content/fieldGroups.ts` y la migración incremental de #10. `src/editorial/content.ts` valida las relaciones contra `available_media`, que excluye retiradas; el workflow vuelve a exigir publicación vigente en submit, approve y publish. El panel solo ofrece medios del sitio que siguen disponibles. `content_links` conserva referencias entre recursos editoriales; las relaciones Media viven en las tablas nativas de Payload y sus versiones, porque su FK apunta exclusivamente a `editorial_resources`.

Para ampliar una colección o un bloque, modifique su fábrica de campos, una migración incremental si cambia el esquema persistido, la proyección autorizada y pruebas REST/Local/PostgreSQL. `src/media/projection.ts` consulta el estado efectivo antes de dar URLs privadas. PDF sigue con descarga autenticada; esta entrega no expone API pública ni garantiza revocación de caché de consumidores futuros.

## Ajustes privados por sitio

Site settings is a private editorial collection based on PR #13 at 35d50cfb9c6a11206db354c8f9ccc1c7588e82f6. It depends only on the existing CMS memberships, native versions, editorial commands and published route claims. A site can create one settings document and revise it through the existing workspace. Both navigation lists keep editorial order and reference published content on the same site. Contact fields, branding and SEO intent are editorial data. This slice adds no public API or routing, indexing or deployment integration.

Set `publishedReferencesOnly: true` when references must target published content even in drafts, as site navigation does. Set `publishedReferencesOnPublish: true` when drafts may refer to unpublished content but publication must wait for its targets. Both policies are registered by server configuration; callers cannot supply them to editorial commands. Private extensions default to same-site reference checks without route claims.
