# PLAN: HU-03 · Reordenar los componentes de una página

Alcance: `SCOPE-HU-03.md` (RF-11, RF-08). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **Movimiento puro** · `apps/cms/src/editorial/composition/reorder.ts` (nuevo) — `moveRow(rows, from, to)` y `moveInGroup(rows, group, from, to)`: devuelven un array nuevo; el segundo reparte los miembros del grupo en las mismas posiciones de `sections` y no toca las demás filas.
2. **Piezas comunes** · `admin/composition/Sortable.tsx` (nuevo), `ComponentCard.tsx`:
   - `SortableComponents` envuelve `DraggableSortable` (`ids`, `onDragEnd({ moveFromIndex, moveToIndex })`, `onDragStart`) y silencia su región en inglés.
   - `SortableComponent` envuelve `DraggableSortableItem` y entrega a la tarjeta la referencia, el estilo y el asa: botón «Arrastrar …» con instrucciones en español.
   - `ComponentCard` acepta `handle`, `style` y `dragging`; sin asa muestra, si se indica, «Posición fija».
3. **Página libre** · `admin/editorial/fields.tsx` — `RepeatableField` en modo composición: lista ordenable, «Mover al final», una sola función de movimiento, foco y anuncio. Las listas repetibles que no son composición no cambian.
4. **Página con plantilla** · `admin/templates/PageComposition.tsx` — una lista ordenable por ubicación; `moveLocal` pasa a `moveInGroup` sobre el grupo visible; «Mover al final» de la ubicación; texto de posición fija en los slots. Se corrige el comentario de cabecera.
5. **Estilos** · `app/(payload)/admin-theme.css` — asa (`touch-action: none`, `user-select: none`, cursor), tarjeta levantada, foco visible. La regla existente de `prefers-reduced-motion` ya anula las transiciones del espacio editorial.
6. **Pruebas y CI** · `test/composition-reorder.test.mjs`, `test/unified-pages.integration.ts`, `test/panel/reorder.spec.ts` (nuevo, en la lista del job `unified-pages-e2e`).

## Punto de entrada
`reorder.ts`: fija qué significa mover antes de tocar la interfaz, y lo comparten botones y arrastre en los dos editores.

## Riesgos
- **Tarjetas altas:** la colisión de `DraggableSortable` es por centro más cercano; con tarjetas expandidas hay que arrastrar más. «Contraer todos» lo facilita; las pruebas arrastran con las tarjetas contraídas.
- **Editores Lexical:** la página libre vuelve a montar las tarjetas al reordenar (clave con `version`); el foco tras soltar se repone a mano.
- **Flecha abajo con teclado y página desplazable:** `body { overflow-x: hidden }` de Payload hace que `@dnd-kit` tome `body` por contenedor desplazable y lo desplace en vez de la página: la flecha abajo no movía nada. `admin-theme.css` usa `overflow-x: clip` en las páginas con listas ordenables; `reorder.spec.ts` mueve hacia abajo con el teclado en los dos editores.
- **Región de `@dnd-kit`:** se silencia buscándola en el DOM. Si una versión futura de Payload la cambia, volverían los anuncios en inglés; no se rompe nada.
- **Arrastre con teclado sin anuncios intermedios:** lo cubren los botones.
- **Pruebas de panel con ratón real:** el arrastre se activa a los 5 px; hay que mover el puntero en varios pasos.

## Verificación prevista
- `test/composition-reorder.test.mjs`: mover arriba, abajo y al final; grupo intercalado con otras filas; índices fuera de rango; el original no se modifica; el orden efectivo de `resolveComposition` sigue al movimiento.
- `test/unified-pages.integration.ts`: reordenar `sections`, guardar, publicar y leer el orden en `/public/v2/page`.
- `test/panel/reorder.spec.ts`: arrastre con ratón en página libre y con plantilla; Subir, Bajar y Mover al final con foco y anuncio; componente de plantilla sin asa y con su explicación; cambio sin guardar; orden tras guardar y recargar; publicar y comprobar API v2 y HTML de la web.
- Los specs existentes de composición (`editorial`, `categories-pages`, `unified-pages`, `draft-diagnostics`, `authorization`), lint, typecheck y build.
