# SCOPE: HU-05 · Publicación directa del editor

Requerimiento: **RF-16**. El mecanismo existe; falta activarlo, demostrarlo con el rol real y hacer legible el historial.

## Qué y por qué
El preset Editor recibe `pages.publish.direct`, cada sitio recibe una revisión de política de Páginas con `allowDirect`, y el historial muestra quién publicó (correo), cuándo, qué versión y en qué modo.

## Módulos involucrados
1. `apps/cms/test/authorization.integration.ts` — prueba con el preset Editor real.
2. `apps/cms` · `editorial/workspace.ts` — el historial devuelve el correo del actor.
3. `apps/cms` · `admin/editorial/HistoryPanel.tsx` y el historial heredado en `EditorialWorkspace.tsx`.
4. `apps/cms/test/panel/authorization.spec.ts` — recorrido en el panel.
5. `docs/runbooks` y `docs/content-model/EDITORIAL_MANUAL.md` — procedimiento de activación.

## NO incluye
- Migraciones, seeds o scripts que toquen roles o políticas.
- Cambios en el flujo revisado, en triggers o en `illapa_direct_policy`.
- Publicación directa de categorías, ajustes o declarativos.
- Restaurar versiones (HU-07).

## Decisiones y supuestos
- **Solo runbook, sin migración ni script.** Al migrar los sitios no existen; un cambio de rol por migración dejaría un evento sin actor y rompería `infra/local/cms/verify-clean.sql`; un script tendría que suplantar a un administrador. Son cuatro operaciones de panel (un rol y tres políticas), ya auditadas con actor real.
- **Quién lo ejecuta:** un administrador que no tenga el rol Editor (no se puede modificar un rol propio).
- **Política:** `model=pages`, perfil vacío, siguiente revisión consecutiva, `allowDirect=true`, `directProfiles=[]` (todos los perfiles). Se copian `reviewers` e `independentPublisher` de la revisión vigente, porque la nueva la sustituye. Una política por perfil prevalece y necesita su propia revisión.
- **Se amplía el preset Editor** (lo que dice la HU), no se crea un rol aparte; el alcance real lo acota la política de cada sitio.
- **Historial:** correo en vez de `usuario #id` (con `usuario #id` si la cuenta ya no existe) y fecha con `formatDate`. Lo ve quien ya puede leer la página.

## Terminada cuando
- Un usuario con solo el preset Editor publica directamente en los tres sitios y recibe 403 en un sitio sin política.
- El historial muestra correo, fecha, versión y «Publicación directa».
- El cambio de rol y las políticas aparecen en la auditoría con su actor.
- Pasan lint, typecheck, build, pruebas unitarias, integración y panel; `verify-clean.sql` no cambia.
