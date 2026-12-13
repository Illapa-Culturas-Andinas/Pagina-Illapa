# PLAN: HU-05 · Publicación directa del editor

Alcance: `SCOPE-HU-05.md` (RF-16). Un commit por módulo, solo con sus pruebas en verde.

## Cambios por módulo (en orden de dependencia)
1. **Prueba de integración** · `apps/cms/test/authorization.integration.ts` — Cuenta con membresía del preset `editor`:
   - `publish-direct` devuelve 403 antes de activar.
   - El administrador añade la capacidad con `payload.update` sobre `authorization-roles` (`overrideAccess: false`) y queda un evento `authorization_roles` con su `actor_id`.
   - Crea la política y `publish-direct` devuelve 200.
   - `editorial_events` y `route_events` registran `publication_mode='direct'`, `actor_id` del editor, `version_id`, `content_hash` no nulo, `reviewer_id` nulo y `policy_id` de la revisión.
   - Otro sitio sin política sigue en 403.
2. **Historial** · `apps/cms/src/editorial/workspace.ts` (consulta del historial, ~línea 259) — `LEFT JOIN users` para devolver `actor_email`; misma autorización de lectura.
3. **Interfaz** · `admin/editorial/HistoryPanel.tsx` y `EditorialWorkspace.tsx` (historial heredado, ~línea 388) — correo y `formatDate`.
4. **Panel** · `test/panel/authorization.spec.ts` — el editor inicia sesión, pulsa «Publicar directamente» y ve su correo, la versión y el modo en el historial.
5. **Runbook** · `docs/runbooks/` (nuevo) y `docs/content-model/EDITORIAL_MANUAL.md` — pasos, comprobación en Auditoría y reversión (revisión con `allowDirect=false`; quitar la capacidad). Actualizar la descripción del preset Editor donde se documente.

## Punto de entrada
La prueba de integración del paso 1: demuestra RF-16 con el preset real antes de tocar la interfaz.

## Riesgos
- Una revisión nueva con `reviewers` por defecto relaja el flujo revisado; el runbook obliga a copiar los valores vigentes.
- El administrador que ejecuta no puede ser miembro del rol Editor.
- Ampliar el preset alcanza a cualquier sitio futuro en cuanto tenga política directa.

## Verificación prevista
Integración y panel en verde; `verify-clean.sql` sin cambios; runbook ejecutado en local sobre EN, ES y PT.
