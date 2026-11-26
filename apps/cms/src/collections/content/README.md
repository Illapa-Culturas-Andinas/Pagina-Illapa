# Contenidos editoriales TER-10

Pages, Tours, Articles, Destinations y Experiences se registran mediante la fábrica TER-9. Las rutas se editan desde el espacio editorial y se publican con su versión exacta.

## Extender los modelos

1. En `fieldGroups.ts`, defina una función que construya campos Payload nuevos en cada llamada. Compóngala en `fields.ts` para los modelos que compartan su significado. Las cinco colecciones usan los mismos grupos de ruta y SEO.
2. En `blocks.ts`, registre la fábrica del bloque con su slug, etiquetas y campos. Añada el slug a `permittedBlocks` en cada modelo que deba admitirlo. El panel obtiene botones y etiquetas de ese esquema. Use `contentReference` para selecciones del sitio.
3. Revise el [contrato de lectura v1](../../../../../docs/content-model/PAGE_BLOCKS_V1.md) y sus tipos. Un consumidor de v1 conoce todos sus discriminantes. Añadir uno requiere acordar otra versión y su compatibilidad con las páginas existentes.
4. Actualice las pruebas de esquema, `test/content.integration.ts` y `test/panel/editorial.spec.ts`. Si cambia el esquema persistido, regenere los tipos, genere la migración incremental, proteja su down y pruebe la cadena en PostgreSQL desechable.

Consulte [modelos, manual SEO, seguridad y contratos](../../../../../docs/content-model/EDITORIAL_MODELS.md). Los medios publicados se seleccionan por sitio según el [manual de medios](../../../../../docs/content-model/MEDIA.md).

Al enviar a revisión, una versión completa admite como máximo 178 referencias publicables a contenidos. Este presupuesto deja espacio para la ruta actual, la portada y hasta 20 ancestros en la proyección pública acotada a 200 rutas. Los borradores pueden superar el presupuesto, pero deben reducir sus referencias antes de enviarse a revisión. Las referencias a medios se validan por separado.
