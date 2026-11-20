# ADR-003 — Registro de rutas derivado de versiones editoriales

Estado: implementado para revisión en TER-10; no autoriza un lanzamiento público.

Las cuatro entradas de navegación no son cuatro almacenes de datos. Tours, Articles, Pages, Destinations y Experiences conservan identidad independiente de URLs y relaciones por sitio. Categories no se agrega sin una responsabilidad distinta.

Se conserva `pathname` en la versión nativa aprobable. Un registro SQL derivado reserva propuestas y mantiene la única ruta publicada por propietario/sitio. La clave global por sitio evita colisiones entre tipos. No se introduce una colección Routes editable, que permitiría separar la revisión de la URL y la del contenido. Su coste es mantener DDL explícito e inspección privada mediante el espacio editorial.

La publicación del contenido y la promoción de ruta comparten la transacción y guard TER-9. El índice SQL conserva la protección de unicidad bajo concurrencia. Se retienen URLs históricas y evidencia inmutable; no hay alias canónicos ni redirecciones implícitas. TER-13/29 decidirán activación y liberación futura.

Se extiende la fábrica con campos compuestos cerrados, serialización determinista y validación de referencias. La interfaz propia llama al mismo servicio seguro en lugar de habilitar escrituras nativas. No hay localización por campo hasta disponer de revisiones por locale. La contención del guard y el crecimiento sin poda siguen siendo límites conocidos, a medir antes de producción.

Ver [modelos, operación y contratos](../content-model/EDITORIAL_MODELS.md). Los modelos no cambian componentes de Royer ni activan dominios. La medioteca binaria por sitio sigue en TER-11.

## Seguimiento de auditoría del PR #9

El editor operativo reutiliza LexicalComposer, RichTextPlugin, ListPlugin, HistoryPlugin y LinkNode de las dependencias Payload 3.93.0, con un adaptador limitado al comando TER-9. Se descartó usar el guardado del formulario nativo: evita el contrato de aprobación. RenderLexical es experimental y el campo nativo difiere las actualizaciones; la captura síncrona y el selector por sitio permanecen en el adaptador. No se implementa otro motor de edición ni conversión HTML/texto. Los links son identidades tipadas del mismo sitio, indexadas y revisadas con el árbol completo.

Home y `/` son equivalentes dentro de Pages. Los enlaces usan JSONB y el índice de referencias existentes. El seguimiento B1 agrega una migración incremental del CHECK de evidencia, conservando columnas, unicidad de rutas e historial inmutable; las migraciones aplicadas no se reescriben. Datos legados incoherentes requieren una nueva revisión, sin modificar evidencia histórica.

La protección local compara snapshots completos, cancela cargas obsoletas y pide guardar/continuar/descartar antes de reemplazar datos. `beforeunload` no ofrece recuperación persistente. La aprobación de Royer sobre campos/plantillas y Categories continúa pendiente de evidencia externa.
