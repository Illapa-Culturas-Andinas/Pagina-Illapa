import { createHash } from 'node:crypto'

/** Taxonomy fields that historical term snapshots may lack. */
export const taxonomyMetadata = ['slug', 'sortOrder', 'indexIntent', 'image']

/** Digest of the approved native version. Pure: shared by the editorial command
 * and the public projections, and unit-testable without Payload. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]))
  return value
}
export function fingerprint(version: object, fields: readonly string[], site: number, taxonomy = false) {
  // Historical snapshots predate taxonomy assignments. Payload materializes absent hasMany values as [].
  // Settings snapshots approved before branding and submenus carry neither value.
  const settings = fields.includes('mainNavigation') && fields.includes('footerNavigation')
  const digestFields = fields.filter(key => !(['categories', 'tags'].includes(key) && Array.isArray(Reflect.get(version, key)) && !Reflect.get(version, key).length) &&
    !(taxonomy && taxonomyMetadata.includes(key) && Reflect.get(version, key) == null) &&
    !(settings && key === 'logo' && Reflect.get(version, key) == null) &&
    // ADR-007 M1 adds slug and primaryCategory to existing page versions as NULL:
    // an absent value must keep the digest of snapshots approved before them.
    !(['slug', 'primaryCategory'].includes(key) && Reflect.get(version, key) == null))
  const value = (key: string) => settings && (key === 'mainNavigation' || key === 'footerNavigation')
    ? withoutEmptySubItems(Reflect.get(version, key)) : Reflect.get(version, key)
  return createHash('sha256').update(JSON.stringify(canonical({ site, content: Object.fromEntries(digestFields.map(key => [key, value(key)])) }))).digest('hex')
}

function withoutEmptySubItems(rows: unknown) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => {
    if (!row || typeof row !== 'object') return row
    const { subItems, ...rest } = row as Record<string, unknown>
    return subItems == null || Array.isArray(subItems) && !subItems.length ? rest : row
  })
}
