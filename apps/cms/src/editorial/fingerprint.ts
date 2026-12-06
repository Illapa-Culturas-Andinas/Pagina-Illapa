import { createHash } from 'node:crypto'
import { settingsV2Fields } from '../collections/siteSettingsPolicy.ts'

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
    !(settings && (key === 'logo' || settingsV2Fields.includes(key)) && absent(Reflect.get(version, key))) &&
    // ADR-007 M1 adds slug and primaryCategory to existing page versions as NULL:
    // an absent value must keep the digest of snapshots approved before them.
    !(['slug', 'primaryCategory'].includes(key) && Reflect.get(version, key) == null) &&
    // TER-46: a page without a linked template keeps the digest it had before.
    !(key === 'template' && Reflect.get(version, key) == null))
  const value = (key: string) => settings && (key === 'mainNavigation' || key === 'footerNavigation')
    ? compatibleSettingsMenu(Reflect.get(version, key))
    : key === 'sections' ? withoutAbsentComposition(Reflect.get(version, key)) : Reflect.get(version, key)
  return createHash('sha256').update(JSON.stringify(canonical({ site, content: Object.fromEntries(digestFields.map(key => [key, value(key)])) }))).digest('hex')
}

/** Digest algorithm identifier. Version 2 (TER-46/47) only adds the composition
 * values of page components (instance identity, template slot, local anchor,
 * visibility) and the linked template; when they are absent (NULL, or `hidden`
 * false, the column defaults of migration ter46) the digest is byte-for-byte the
 * version 1 digest, so every revision approved before TER-46 still verifies.
 * A revision that uses composition is digested with its values. */
export const fingerprintAlgorithm = 'illapa-content/2'
const compositionKeys = ['instanceId', 'slot', 'placement', 'anchor', 'hidden']

function withoutAbsentComposition(rows: unknown) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row
    return Object.fromEntries(Object.entries(row as Record<string, unknown>).filter(([key, item]) =>
      !(compositionKeys.includes(key) && (item == null || key === 'hidden' && item === false))))
  })
}

const absent = (value: unknown) => value == null || Array.isArray(value) && !value.length

// New nullable columns and Payload's unchecked checkbox must preserve a TER-13
// revision's digest. Meaningful new values are always part of the evidence.
function compatibleSettingsMenu(rows: unknown): unknown {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => {
    if (!row || typeof row !== 'object') return row
    const { subItems, linkKind, externalUrl, hidden, ...rest } = row as Record<string, unknown>
    return { ...rest, ...(linkKind != null ? { linkKind } : {}), ...(externalUrl != null ? { externalUrl } : {}),
      ...(hidden === true ? { hidden } : {}), ...(absent(subItems) ? {} : { subItems: compatibleSettingsMenu(subItems) }) }
  })
}
