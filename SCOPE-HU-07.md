# SCOPE: HU-07 · Restaurar una versión publicada

Requerimiento: **RF-22**. Hoy no existe nada para páginas; la restauración de plantillas sirve de patrón, no de código.

## Qué y por qué
El editor recupera el contenido de una publicación anterior como borrador nuevo, que vuelve a pasar por el flujo de publicación.

## Módulos involucrados
1. `apps/cms` · `access/capabilities.ts`, `editorial/workflow.ts`.
2. `apps/cms` · migración: tabla `editorial_restorations`.
3. `apps/cms` · `editorial/workspace.ts` (historial).
4. `apps/cms` · `admin/editorial/HistoryPanel.tsx`, `request.ts`, `EditorialWorkspace.tsx`.

## NO incluye
- Republicar directamente o revertir la web sin pasar por el flujo.
- `restoreVersion` nativo de Payload ni abrir `readVersions` (siguen bloqueados en `editorial/collection.ts`).
- Restaurar ruta, slug, categoría, plantilla o perfil.
- Categorías, etiquetas y ajustes.
- «Ver esta versión antes de restaurar» con la vista previa de HU-04: opcional y posterior.

## Decisiones y supuestos
- **Acción `restore`**, solo para páginas, autorizada como la edición que es (`pages.update`; la base de datos no conoce otra acción, así que no entra en el mapa de capacidades), comando `{ action, id, expectedVersion, version }`. Estados admitidos: borrador, rechazada y publicada. En revisión o aprobada devuelve 409 («devuelva a borrador»), para no descartar una ronda sin decisión.
- **Origen:** `version` debe tener un evento `publish` de ese documento en `editorial_events` y no ser la versión vigente (409). Se lee con `findVersions` y se exige que su huella coincida con `editorial_revisions`; si no, 409.
- **Se restaura:** todo el contenido que no figura en la lista siguiente: título, resumen, cuerpo, SEO, `sections`, referencias de medios, enlaces y páginas relacionadas, y datos de perfil.
- **Se conserva del borrador vigente:** slug, ruta, cambio de ruta, categoría principal, categorías, etiquetas, plantilla, tipo de página y definición de perfil. Es coherente con el «fuera de alcance» de HU-03 y evita reabrir rutas y alias.
- **Referencias que ya no existen:** el contenido restaurado pasa por la misma validación que una edición. Si la plantilla o el perfil vigentes difieren de los del origen, 409 con el motivo. Medios retirados o páginas ya no disponibles dan el error de referencias existente.
- **Auditoría:** el evento se registra como `edit`, lo que deja intactos el trigger de autoridad y la atestación (la acción forma parte de la firma y el primer evento de una revisión solo admite `create` o `edit`). El origen va en `editorial_restorations` (colección, documento, versión nueva, versión de origen, huella de origen, actor), solo inserción, con trigger que exige que el origen sea una publicación del mismo documento, con la huella registrada, y que quien restaura sea el autor de la versión nueva. El historial lo muestra como «Restauración de la versión N».
- **Interfaz:** en «Historial», lista «Versiones publicadas» (fecha, actor, modo, versión, vigente). «Restaurar como borrador» abre un `<dialog>` de confirmación y queda deshabilitado con cambios sin guardar.

## Terminada cuando
- Restaurar crea una versión nueva en borrador con el contenido de la publicación elegida.
- Lo público no cambia hasta publicar.
- Huella alterada 409, sin permiso 403, versión no publicada o de otra página 404 o 409.
- El historial muestra quién restauró y desde qué versión.
- Pasan lint, typecheck, build, pruebas unitarias, integración y panel; migración probada en ambos sentidos.
