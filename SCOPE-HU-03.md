# SCOPE: HU-03 · Reordenar los componentes de una página

Requerimientos: **RF-11** (arrastrar y soltar) y **RF-08** (subir, bajar y mover al final). Revoca la exclusión de arrastrar y soltar del MVP (decisión del 10/12/2026).

## Qué y por qué
El editor cambia el orden de los componentes de una página arrastrándolos por un asa, o con los botones Subir, Bajar y Mover al final. Es una lista ordenable, no un canvas. El orden es el del array `sections` del borrador: se guarda con «Guardar borrador» y es el que sirve la web al publicar.

## Módulos involucrados
1. `apps/cms` · `editorial/composition/reorder.ts` (nuevo) — funciones puras que mueven filas de `sections`.
2. `apps/cms` · `admin/composition` — `ComponentCard.tsx` (asa) y `Sortable.tsx` (nuevo, sobre `DraggableSortable` de `@payloadcms/ui`).
3. `apps/cms` · `admin/editorial/fields.tsx` — página libre (`RepeatableField` en modo composición).
4. `apps/cms` · `admin/templates/PageComposition.tsx` — página con plantilla.
5. `apps/cms` · `app/(payload)/admin-theme.css` — asa, estado de arrastre.
6. `apps/cms/test` y `.github/workflows/ci.yml` — pruebas unitarias, de integración y de panel.

## NO incluye
- Mover componentes entre páginas o rutas; renombrar rutas; cambiar plantilla o categoría.
- Cambiar el selector «Posición» de las plantillas flexibles: un componente local cambia de ubicación solo con ese selector, nunca arrastrando.
- Mover o reordenar los componentes de plantilla (slots): su orden lo fija la publicación de la plantilla.
- Arrastre en las demás listas repetibles (preguntas de una FAQ, etapas, menús) ni en el editor de plantillas.
- Dependencias nuevas, cambios de esquema, del contrato público o de `resolveComposition`.

## Decisiones y supuestos
- **Componentes de `@payloadcms/ui`** (`DraggableSortable`, `DraggableSortableItem`): ratón, táctil y teclado sobre el asa (Espacio, flechas, Espacio; Esc cancela). `@dnd-kit` no pasa a ser dependencia directa.
- **Un grupo, una lista ordenable.** En una página con plantilla cada ubicación (`Al inicio`, antes o después de un componente de plantilla, `Al final`) es su propia lista: el arrastre no puede salir de ella. Los componentes de plantilla quedan fuera de toda lista: ni se arrastran ni son destino.
- **Por qué no se mueve, a la vista:** cada componente de plantilla muestra «Posición fija» y la restricción «no se puede mover ni recibe componentes arrastrados»; cada componente local, que solo se reordena dentro de su ubicación.
- **«Mover al final»:** en página libre, a la última posición; con plantilla, a la última de su ubicación. El arreglo existente de un ancla perdida («Mover … al final») no cambia.
- **Una sola operación de movimiento** (`moveRow`, `moveInGroup`) para botones y arrastre. Con plantilla el grupo es el que se ve en pantalla; las filas de otros grupos, las ocultas en conflicto y las que ocupan un slot conservan su sitio en `sections`.
- **El arrastre no guarda:** modifica el borrador en memoria como los botones y cuenta como cambio sin guardar.
- **Anuncios en español** en la región `aria-live` que ya existe (al levantar y al soltar; nada si no cambia de posición). La región de `@dnd-kit`, en inglés y con identificadores internos, se silencia: el componente de Payload no permite traducirla. Los pasos intermedios del arrastre con teclado no se anuncian; los botones son la vía recomendada con lector de pantalla y así lo dicen las instrucciones del asa.
- **Foco:** tras un botón, en ese mismo botón (o el contrario si queda deshabilitado); tras soltar, en el asa del componente movido.
- **Movimiento reducido:** sin transición de las tarjetas con `prefers-reduced-motion`.

## Terminada cuando
- Se arrastra un componente a otra posición en página libre y, con plantilla, dentro de su ubicación.
- Subir, Bajar y Mover al final funcionan con teclado, conservan el foco y anuncian el resultado.
- Un componente de plantilla no tiene asa ni botones de movimiento y explica por qué con texto visible.
- Tras reordenar, guardar y publicar, la API pública v2 y la web muestran ese orden.
- Pasan lint, typecheck, build, pruebas unitarias, integración y panel.
