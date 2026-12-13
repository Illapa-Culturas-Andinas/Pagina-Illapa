import { externalImageHosts, validateExternalLink } from '../../../../packages/contracts/components-v1.ts'
import { navigationItems, navigationSubItems } from '../../../../packages/contracts/public-catalog-v1.ts'
import { contactEmailPattern, contactPhonePattern, footerColumnLimit, footerLinkLimit, socialNetworks, whatsappPattern } from '../../../../packages/contracts/public-settings-v2.ts'

type Row = Record<string, unknown>
const record = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const present = (value: unknown) => value != null && value !== ''

export const settingsV2Fields = ['favicon', 'brandTone', 'headerMode', 'contactWhatsapp', 'contactAddress', 'socialLinks', 'footerColumns', 'externalImageHosts']

export function settingsLinkKind(row: Row) {
  return row.linkKind ?? 'page'
}

/** Payload's polymorphic array adapter preserves a prior value at the same row
 * path when a relationship is omitted. Explicit clears are part of the write. */
export function settingsWriteData(data: Row) {
  const result = { ...data }
  const links = (value: unknown): unknown => Array.isArray(value) ? value.map(row => {
    if (!record(row)) return row
    const kind = settingsLinkKind(row)
    return { ...row, ...(kind === 'external' || kind === 'group' ? { target: null } : { externalUrl: null }),
      ...(Array.isArray(row.subItems) ? { subItems: links(row.subItems) } : {}) }
  }) : value
  for (const key of ['mainNavigation', 'footerNavigation']) if (Array.isArray(data[key])) result[key] = links(data[key])
  if (Array.isArray(data.footerColumns)) {
    result.footerColumns = data.footerColumns.map(column => record(column) ? { ...column, links: links(column.links) } : column)
  }
  return result
}

export function settingsIssues(data: Row, complete: boolean, fail: (path: string) => never, previous?: Row) {
  try { externalImageHosts(data.externalImageHosts) } catch { fail('externalImageHosts requiere dominios públicos exactos, uno por línea') }
  function rows(value: unknown, max: number, path: string) {
    if (value == null) return []
    if (!Array.isArray(value) || value.length > max || !value.every(record)) fail(path)
    return value as Row[]
  }
  // Historical destinations may be kept or removed, with at most the prior
  // number of occurrences of each relation. New targets are pages/categories.
  const legacy = new Map<string, number>()
  function legacyTarget(row: Row) {
    if (row.linkKind != null || !record(row.target)) return null
    const { relationTo, value } = row.target
    return relationTo && relationTo !== 'pages' && relationTo !== 'categories' ? `${relationTo}:${value}` : null
  }
  function countPrevious(value: unknown) {
    if (!Array.isArray(value)) return
    for (const row of value) {
      if (!record(row)) continue
      const key = legacyTarget(row)
      if (key) legacy.set(key, (legacy.get(key) ?? 0) + 1)
      countPrevious(row.subItems)
      countPrevious(row.links)
    }
  }
  if (previous) {
    for (const key of ['mainNavigation', 'footerNavigation', 'footerColumns']) countPrevious(previous[key])
  }
  function https(value: unknown, path: string) {
    let url: string
    try { url = validateExternalLink(value) } catch { fail(path + ' requiere una URL https pública y sin credenciales') }
    if (url.length > 2000) fail(path + ' supera el límite de 2000 caracteres')
  }
  function menu(value: unknown, maximum: number, path: string, parent = false) {
    rows(value, maximum, path).forEach((row, index) => {
      const at = `${path}.${index + 1}`
      const kind = settingsLinkKind(row)
      const relation = record(row.target) ? row.target.relationTo : undefined
      const key = previous && legacyTarget(row)
      if (key) {
        const remaining = legacy.get(key) ?? 0
        if (!remaining) fail(at + ' requiere una página, una categoría o un enlace externo')
        legacy.set(key, remaining - 1)
      }
      if (kind === 'group' && !parent) fail(at + ' no admite agrupadores')
      if (kind === 'external' || kind === 'group') {
        if (present(row.target)) fail(at + ' admite un solo destino')
      } else {
        if (complete && !relation) fail(at + ' requiere un destino')
        if (relation && (kind === 'category' ? relation !== 'categories' :
          kind !== 'page' || (row.linkKind != null ? relation !== 'pages' : relation === 'categories'))) fail(at + ' tiene un destino incompatible')
      }
      if (kind === 'external') {
        if (complete || present(row.externalUrl)) https(row.externalUrl, at)
      } else if (present(row.externalUrl)) fail(at + ' admite un solo destino')
      if (parent) menu(row.subItems, navigationSubItems, at + '.subItems')
    })
  }
  menu(data.mainNavigation, navigationItems, 'mainNavigation', true)
  menu(data.footerNavigation, navigationItems, 'footerNavigation', true)
  for (const column of rows(data.footerColumns, footerColumnLimit, 'footerColumns')) {
    menu(column.links, footerLinkLimit, 'footerColumns.links')
  }
  const networks = new Set<unknown>()
  for (const row of rows(data.socialLinks, socialNetworks.length, 'socialLinks')) {
    if (present(row.network)) {
      if (networks.has(row.network)) fail('socialLinks repite una red')
      networks.add(row.network)
    }
    if (complete || present(row.externalUrl)) https(row.externalUrl, 'socialLinks')
  }
  if (present(data.contactEmail) && !contactEmailPattern.test(String(data.contactEmail))) fail('contactEmail requiere un correo válido')
  if (present(data.contactPhone) && !contactPhonePattern.test(String(data.contactPhone))) fail('contactPhone requiere un teléfono válido')
  if (present(data.contactWhatsapp) && !whatsappPattern.test(String(data.contactWhatsapp))) fail('contactWhatsapp requiere formato internacional')
}
