# PLAN: HU-07 · Restaurar una versión publicada

Alcance: `SCOPE-HU-07.md` (RF-22). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **Capacidad** · ninguna nueva: `restore` se autoriza con la acción `edit` (`illapa_can_editorial` no conoce otra) y el mapa `pageCapabilities` no cambia.
2. **Base de datos** · migración con `payload migrate:create`: tabla `editorial_restorations` con FK a `editorial_revisions`, trigger de inmutabilidad y trigger que exige que el origen sea una publicación del mismo documento; termina con `SELECT illapa_apply_privileges()`; `down` con `assertDisposableDown`.
3. **Flujo** · `apps/cms/src/editorial/workflow.ts`: la lista de campos admitidos acepta `version` (~línea 69). `restore` construye el contenido desde el snapshot verificado, reutiliza la rama `create|edit` (~164-254) e inserta la fila de restauración en la misma transacción.
4. **Lectura** · `apps/cms/src/editorial/workspace.ts` (consulta del historial, ~267): `LEFT JOIN editorial_restorations` y lista de publicaciones.
5. **Interfaz** · `admin/editorial/HistoryPanel.tsx`, `request.ts` (`decisionSummary`), `EditorialWorkspace.tsx` (`run('restore', { version })`).

## Punto de entrada
El paso 3, con su prueba de integración: demuestra RF-22 antes de tocar la interfaz.

## Riesgos
- La rama `edit` asume contenido enviado por el cliente (`draftInput`, `assertInstanceIdentity`); hay que comprobar que acepta un snapshot completo.
- Perfiles con identidad de producto estable (`workflow.ts`, ~202).
- Un snapshot antiguo puede referir componentes de una versión de plantilla ya sustituida; la composición existente resuelve los huecos retirados, pero debe probarse.

## Verificación prevista
- `test/page-restore.integration.ts`, dentro de `.github/scripts/profiles-integration.sh` (base desechable con rol propietario): borrador nuevo, público intacto hasta publicar, huella alterada, 403, estados no admitidos, plantilla distinta, up/down/up.
- `test/panel/restore.spec.ts` en la lista del job MVP (`ci.yml:580`): lista de versiones, confirmación, borrador restaurado y entrada en el historial.
- Lint, typecheck, build y pruebas unitarias.
