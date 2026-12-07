import { APIError } from 'payload'
import { ComponentPolicyError, componentAllowed, componentLimits, parseVideoUrl, validateExternalImage, validateExternalLink } from '../../../../packages/contracts/components-v1.ts'
import { publicComponentsLimit } from '../../../../packages/contracts/public-page-v2.ts'
import { isStableId, placements } from './composition/model.ts'

/** ADR-007 §2.6–2.7: component rules the generic field walk cannot express.
 * Runs on every draft save (format of the values present) and, with
 * `complete`, before submit, approval and publication. The CMS never fetches
 * an editorial URL; it only checks its shape. */

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const filled = (value: unknown) => typeof value === 'string' && value.trim() !== ''

function fail(path: string, message: string): never {
  throw new APIError(`Contenido inválido en ${path}: ${message}`, 400)
}

function policy(path: string, check: () => unknown) {
  try { check() } catch (error) {
    if (error instanceof ComponentPolicyError) fail(path, error.message)
    throw error
  }
}

export type ComponentContext = { profile: string; effective?: ReadonlySet<number>; allowedImageHosts?: readonly string[]; historical?: boolean }
export function validateComponents(sections: unknown, complete: boolean, context?: ComponentContext) {
  if (sections == null) return
  if (!Array.isArray(sections)) fail('sections', 'formato no válido')
  if (sections.length > componentLimits.sectionsPerPage) fail('sections', `admite como máximo ${componentLimits.sectionsPerPage} componentes`)
  // The public v2 contract carries at most publicComponentsLimit components: the
  // introduction (body) adds one and each legacy 'prose' block projects into two.
  const projected = 1 + sections.length + sections.filter(row => record(row) && row.blockType === 'prose').length
  if (projected > publicComponentsLimit) fail('sections', `la página publicaría ${projected} componentes y el contrato público admite ${publicComponentsLimit}. Reduzca componentes o bloques de texto con encabezado (v1).`)
  validateInstances(sections)
  const strict = complete
  sections.forEach((row, index) => {
    if (!record(row)) fail(`sections.${index}`, 'formato no válido')
    const at = `componente ${index + 1}`
    // A hidden instance keeps unfinished data; it must be completed to be shown (TER-47).
    const effective = row.hidden !== true && (!context?.effective || context.effective.has(index))
    const complete = strict && effective
    if (row.schemaVersion != null && row.schemaVersion !== 1) fail(at, 'versión de esquema no admitida')
    if (effective && context && !(context.historical && row.schemaVersion == null) && !componentAllowed(row.blockType, context.profile)) {
      fail(at, `el componente no se admite en el perfil ${context.profile}`)
    }
    if (row.blockType === 'governed-image') {
      if (row.source != null && row.source !== 'media' && row.source !== 'external') fail(at, 'origen de imagen no admitido')
      if (row.source === 'external') {
        if (row.image != null && row.image !== '') fail(at, 'una imagen externa no puede tener además un medio de biblioteca')
        if (filled(row.externalUrl)) policy(at, () => effective && context?.allowedImageHosts !== undefined
          ? validateExternalImage(row.externalUrl, context.allowedImageHosts) : validateExternalLink(row.externalUrl))
        for (const key of ['externalUrl', 'alt', 'license', 'credit']) if (complete && !filled(row[key])) fail(`${at}.${key}`, 'dato obligatorio para una imagen externa')
      } else {
        if (complete && row.image == null) fail(at, 'elija una imagen de la biblioteca')
        if (['externalUrl', 'alt', 'license', 'credit'].some(key => filled(row[key]))) fail(at, 'los datos externos requieren elegir el origen URL externa')
      }
    }
    if (row.blockType === 'video' && filled(row.url)) policy(`${at} (vídeo)`, () => parseVideoUrl(row.url))
    if (row.blockType === 'links' && Array.isArray(row.items)) row.items.forEach((item, position) => {
      if (!record(item)) return
      const where = `${at} (enlace ${position + 1})`
      if (item.kind === 'external') {
        if (item.page != null) fail(where, 'un enlace externo no puede apuntar también a una página')
        if (filled(item.url)) policy(where, () => validateExternalLink(item.url))
        else if (complete) fail(where, 'indique la dirección https del enlace externo')
      } else if (item.kind === 'internal') {
        if (filled(item.url)) fail(where, 'un enlace interno no admite dirección externa; elija una página')
        if (complete && item.page == null) fail(where, 'elija la página de destino')
      }
    })
    if (row.blockType === 'table' && Array.isArray(row.rows)) {
      const columns = Array.isArray(row.columns) ? row.columns.length : 0
      row.rows.forEach((tableRow, position) => {
        const cells = record(tableRow) && Array.isArray(tableRow.cells) ? tableRow.cells.length : 0
        if (cells > columns) fail(`${at} (fila ${position + 1})`, `tiene ${cells} celdas y la tabla ${columns} columnas`)
        if (complete && cells !== columns) fail(`${at} (fila ${position + 1})`, `debe tener exactamente ${columns} celdas, una por columna`)
      })
    }
  })
}

/** TER-46/47 (A2) · An instance identity belongs to the component that received
 * it: the server assigns it (draftInput) and a later revision may only keep it
 * on a component of the same type. A submitted identity must be one the page's
 * current working revision holds with that type; an identity that left the page
 * never comes back. Every revision of a page derives from the previous working
 * revision, so an identity names one type in all of them. */
export function assertInstanceIdentity(previous: unknown, submitted: unknown) {
  if (!Array.isArray(submitted)) return
  const types = new Map<string, unknown>()
  if (Array.isArray(previous)) for (const row of previous) if (record(row) && isStableId(row.instanceId)) types.set(row.instanceId, row.blockType)
  submitted.forEach((row, index) => {
    if (!record(row) || row.instanceId == null || row.instanceId === '') return
    const at = `componente ${index + 1}`
    if (!isStableId(row.instanceId) || !types.has(row.instanceId)) fail(at, 'identificador de instancia desconocido en esta página; los componentes nuevos reciben su identidad del servidor')
    if (types.get(row.instanceId) !== row.blockType) fail(at, 'una instancia conserva el tipo con el que se creó; añada un componente nuevo para otro tipo')
  })
}

/** TER-46/47 · Structural rules of component instances (pure; the template side
 * is checked against its publications in composition/store.ts). */
function validateInstances(sections: unknown[]) {
  const seen = new Set<string>(), slots = new Set<string>()
  sections.forEach((row, index) => {
    if (!record(row)) return
    const at = `componente ${index + 1}`
    const value = (key: string) => row[key] == null || row[key] === '' ? null : row[key]
    const instance = value('instanceId'), slot = value('slot'), placement = value('placement'), anchor = value('anchor')
    if (instance !== null) {
      if (!isStableId(instance)) fail(at, 'identificador de instancia no válido')
      if (seen.has(instance)) fail(at, 'identificador de instancia duplicado')
      seen.add(instance)
    }
    if (row.hidden != null && typeof row.hidden !== 'boolean') fail(at, 'visibilidad no válida')
    if (slot !== null) {
      if (!isStableId(slot)) fail(at, 'componente de plantilla no válido')
      if (slots.has(slot)) fail(at, 'dos componentes de la página ocupan el mismo componente de la plantilla')
      if (placement !== null || anchor !== null) fail(at, 'un componente de la plantilla no admite posición local')
      if (row.blockType === 'prose') fail(at, 'el bloque de texto v1 no puede ocupar un componente de plantilla')
      slots.add(slot)
    }
    if (placement !== null && !(placements as readonly unknown[]).includes(placement)) fail(at, 'posición local no válida')
    if ((placement === 'before' || placement === 'after') !== (anchor !== null)) fail(at, 'indique el componente de referencia solo para «antes de» o «después de»')
    if (anchor !== null && !isStableId(anchor)) fail(at, 'componente de referencia no válido')
  })
}
