# Extensiones editoriales privadas

Registre una coleccion en `createCMSConfig()` con `editorialCollection({ slug, fields })`.
El registro crea versiones y borradores nativos, lectura restringida a membresias del sitio y escrituras exclusivamente por `/editorial`. Una extension nueva no recibe rutas por defecto ni aparece automaticamente en el espacio editorial o contratos publicos. `travel-resources` en `test/editorial.config.ts` ejercita ese comportamiento en una base desechable.

El contrato admite texto, area de texto, numero, fecha, seleccion, relacion, Lexical, grupo, array y bloques. La validacion recursiva rechaza localizacion por campo, JSON libre, uploads y tipos no admitidos. Cada relacion editorial debe referir a un documento del mismo `siteId`. Para reutilizar campos o bloques, use funciones que devuelvan objetos nuevos; `proseBlock()` y `selectionBlock()` son ejemplos.

Integrar una extension al panel, referencias o rutas exige un contrato y una migracion Payload/PostgreSQL revisados. `routable: true` solo se declara hoy para las cinco colecciones existentes: `route_claims` restringe los slugs mediante un CHECK SQL. La extension privada no puede asumir una URL publica. Un cambio de esquema se genera y prueba contra una base desechable; nunca se ejecuta `push` o `migrate` sobre datos persistentes como parte de este registro.

## Prueba desechable travel-resources

La definición en `apps/cms/test/editorial.config.ts` registra título, categoría y etiqueta con las fábricas de `src/collections/content/fieldGroups.ts` y una sección de prosa de `src/collections/content/blocks.ts`. La instalación SQL en `apps/cms/test/fixture-schema.ts` agrega las tablas privadas y sus versiones después de aplicar las migraciones existentes a la base de integración. La configuración de producción conserva su catálogo.

`test/editorial.integration.ts` cubre REST, Local API, membresías, versiones, revisión, concurrencia y publicación privada. `test/panel/travel-resources.spec.ts` verifica la lista nativa y la lectura de un borrador con taxonomías y bloque. La autoría en el espacio editorial personalizado requiere integrar y revisar sus formularios.

El adaptador interno `src/routing/projection.ts` acepta una ruta publicada del resolver y exige una política explícita para el sitio y la colección. Entrega únicamente el pathname. El contrato se prueba en `test/projection.test.mjs`. Habilitar rutas para travel-resources requiere revisar el resolver, la restricción SQL y la política de publicación y SEO. La integración de medios requiere conciliar primero el esquema y la autorización de PR #10.
