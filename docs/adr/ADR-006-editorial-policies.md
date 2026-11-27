# ADR-006 · Políticas editoriales por sitio y modelo

**Propuesta · 26 de noviembre de 2026 · TER-44**

TER-9 exige un editor, una revisión independiente del autor y un publicador con permisos vigentes. Algunos equipos requieren dos revisores o una tercera persona para publicar. Proponemos parámetros cerrados sobre esas mismas transiciones. Un motor de expresiones ampliaría la superficie de autorización y dificultaría reproducir una decisión histórica.

**Alcance code-first (propuesta del 27/11/2026, sin aprobar).** Una política solo parametriza quién puede aprobar y publicar mediante las transiciones existentes. No autoriza la exposición pública de campos, DTO ni rutas nuevas, consultas comerciales, indexación o SEO, y no configura plantillas, layout ni presentación, que se desarrollan en código.

Cada nueva fila de Editorial Policies define la versión consecutiva de un sitio y modelo para los envíos futuros. El envío referencia esa fila en el evento inmutable. Una referencia nula aplica TER-9, incluso en expedientes anteriores a la migración. Cada devolución y reenvío inicia una ronda independiente. Los eventos de aprobación parciales conservan la identidad del votante. Publicar comprueba el quórum, las membresías actuales y la separación de personas dentro de la transacción editorial.

La política puede exigir un segundo rol de sitio al revisor y limitar el envío a revisión sin permitir publicación. El rechazo sigue disponible para revisores independientes del autor.

La administración global y la delegación de políticas son independientes de las membresías editoriales. Una delegación concede administración de políticas para un sitio. Solo un administrador global puede concederla o revocarla a otra persona. La última decisión se consulta bajo el mismo bloqueo que la publicación y las membresías. Una revocación conserva las versiones emitidas y su evidencia.

Los registros declarativos TER-42 usan estas mismas políticas con el modelo `declarative-entries` por sitio, a través de su propio comando de flujo (ver [ADR-004](./ADR-004-declarative-content.md)); las políticas por tipo declarativo quedan pendientes. Los medios conservan su flujo TER-11. Un mecanismo de emergencia requiere otra decisión.

**Consecuencias y recuperación.** El historial crece con cada decisión. Una exigencia superior al número de revisores disponibles impide completar la ronda. Tras una revocación se puede devolver el documento y enviarlo de nuevo. La vuelta operativa requiere restaurar un backup compatible en otra base. El down elimina evidencia y exige un clon desechable acreditado. La aceptación del ADR y del alcance de delegación corresponde al equipo responsable.
