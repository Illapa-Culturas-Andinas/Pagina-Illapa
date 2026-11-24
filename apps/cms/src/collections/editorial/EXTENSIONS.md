# Extensiones editoriales privadas

Registre una coleccion en `createCMSConfig()` con `editorialCollection({ slug, fields })`.
El registro crea versiones y borradores nativos, lectura restringida a membresias del sitio y escrituras exclusivamente por `/editorial`. Una extension nueva no recibe rutas por defecto ni aparece automaticamente en el espacio editorial o contratos publicos. `editorial-fixture` en `test/editorial.config.ts` ejercita ese comportamiento en una base desechable.

El contrato admite texto, area de texto, numero, fecha, seleccion, relacion, Lexical, grupo, array y bloques. La validacion recursiva rechaza localizacion por campo, JSON libre, uploads y tipos no admitidos. Cada relacion editorial debe referir a un documento del mismo `siteId`. Para reutilizar campos o bloques, use funciones que devuelvan objetos nuevos; `proseBlock()` y `selectionBlock()` son ejemplos.

Integrar una extension al panel, referencias o rutas exige un contrato y una migracion Payload/PostgreSQL revisados. `routable: true` solo se declara hoy para las cinco colecciones existentes: `route_claims` restringe los slugs mediante un CHECK SQL. La extension privada no puede asumir una URL publica. Un cambio de esquema se genera y prueba contra una base desechable; nunca se ejecuta `push` o `migrate` sobre datos persistentes como parte de este registro.
