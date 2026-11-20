# TER-10: migración de evidencia de cambios de URL

`20261120_200000_ter10_integrity` reemplaza únicamente el CHECK de `route_events`. No cambia columnas, no modifica eventos ni deshabilita triggers. Las migraciones originales permanecen intactas: se comprobó su aplicación previa en una base desechable del proyecto. `push: false` continúa vigente. No ejecutar estos ensayos sobre bases persistentes.

## Invariante SQL

Se permiten primera publicación (`old_pathname IS NULL`) y publicación sin cambio de pathname sin exigir motivo/decisión/nota. Cuando las rutas difieren se exigen motivo y nota no nulos con al menos un carácter que no sea espacio en blanco, y decisión no nula en `replace` o `redirect-proposal`. Se mantiene también el CHECK independiente de decisiones permitidas. Los campos opcionales de primera publicación no se convierten globalmente en NOT NULL.

La restricción nueva se llama `route_events_change_evidence_check`. Usa `IS NOT NULL` explícito y `[[:space:]]`, que cubre espacios, tabulaciones y saltos de línea. Así, la rama de evidencia incompleta resulta FALSE, no UNKNOWN. La política evita el caso de NULL que [PostgreSQL admite en un CHECK](https://www.postgresql.org/docs/17/ddl-constraints.html).

## Aplicación y compatibilidad

1. Confirmar identidad del entorno, historial con `payload migrate:status`, respaldo completo y restauración verificada en un clon. El comando del proyecto es `pnpm --filter @illapa/cms migrate`; `db:preflight` no certifica equivalencia del esquema.
2. Revisar los registros incompatibles mediante esta consulta de solo lectura:

   ```sql
   SELECT id, site_id, collection, document_id, version_id
   FROM route_events
   WHERE old_pathname IS NOT NULL AND old_pathname <> pathname
     AND NOT (
       reason IS NOT NULL AND reason ~ '[^[:space:]]'
       AND decision IS NOT NULL AND decision IN ('replace', 'redirect-proposal')
       AND note IS NOT NULL AND note ~ '[^[:space:]]'
     );
   ```

3. Si hay registros incompatibles, **detener la actualización**. Conservar el respaldo y la evidencia original; investigar la revisión, los actores y el origen del dato en un clon. No inventar motivos/impactos, no eliminar eventos y no desactivar su trigger. Se requiere un plan aprobado de recuperación desde evidencia verificable, o una migración futura que modele explícitamente la excepción histórica sin falsificarla. Esta entrega no implementa esa remediación ni permite continuar con un CHECK sin validar.
4. Ensayar la migración en el clon. `up` toma un bloqueo ACCESS EXCLUSIVE, vuelve a contar incompatibilidades dentro de la transacción de Payload y, solo si no hay ninguna, reemplaza y valida el CHECK. El bloqueo cubre preflight y reemplazo; no existe una ventana para insertar evidencia incompleta. El escaneo/bloqueo requiere planificar una ventana según el tamaño de la tabla y la carga.
5. Si el preflight falla, el CLI informa el número de eventos incompatibles y este runbook; la transacción revierte sin registrar la migración ni cambiar datos o el CHECK anterior. No reintentar indefinidamente sin investigar. Ante un error posterior, revisar el estado y el respaldo antes de cualquier recuperación. No utilizar `migrate:down` sobre bases persistentes.

## Reversión y recuperación

El `down` nuevo restaura el CHECK anterior sin borrar contenido ni eventos y mantiene la inmutabilidad. Conserva el guard de identidad desechable/OID/caducidad: solo se ensaya sobre clones atestiguados, porque reintroduce la política SQL débil. La recuperación operativa requiere una corrección hacia delante revisada o un respaldo completo verificado, no deshacer automáticamente todas las migraciones de un batch.

`content-recovery.sh` restaura un respaldo poblado, ejecuta `test:route-migration` en su clon atestiguado y comprueba upgrade compatible, reversión sin pérdida y rechazo de un historial incompatible. El caso inválido se crea y revierte dentro de una transacción de prueba: no se corrige ni elimina un evento histórico. Después se ensaya down/up de todos los batches solo en ese clon. Otra restauración conserva filas, CHECK validado y trigger; una inserción directa con NULL debe fallar también en la base restaurada.

## Completitud editorial relacionada con B2

Los campos obligatorios de tipo array, blocks o relationship múltiple no pueden ser `[]` al enviar, aprobar o publicar. Los campos anidados se validan recursivamente. En borradores se admiten campos pendientes (`null`, ausentes y arrays vacíos), pero no estructuras malformadas ni IDs inválidos. Las relaciones opcionales pueden ser `[]`. Una cadena vacía no representa un array/grupo/relación válido.

El rechazo conserva versión, datos y estado del borrador; no crea aprobación ni modifica la publicación anterior. El editor completa la selección y obtiene otra versión revisada por una persona autorizada diferente. Los permisos, referencias por sitio y writes nativos bloqueados siguen aplicando. Un snapshot legado en revisión también debe superar la completitud actual para aprobarse; puede rechazarse o corregirse mediante una revisión nueva.

Pruebas: `content-completeness.test.mjs`, `route-evidence.integration.ts`, `route-migration.integration.ts`, `route-evidence-restored.sql`, recorrido selection REST/Local API en `content.integration.ts` y recorrido Chromium de selección obligatoria. Los rechazos SQL negativos comprueban SQLSTATE y nombre de constraint; un error ajeno falla la suite. No se usan mocks para PostgreSQL, permisos o publicación.
