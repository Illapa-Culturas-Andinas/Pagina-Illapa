import { createHash } from 'node:crypto'
import { settingsV2Fields } from '../collections/siteSettingsPolicy.ts'

/** Taxonomy fields that historical term snapshots may lack. */
export const taxonomyMetadata = ['slug', 'sortOrder', 'indexIntent', 'image',
  // ADR-007 §2.3 category configuration (TER-37), absent from earlier snapshots.
  'defaultProfile', 'landingPage', 'seoTitle', 'seoDescription']
/** ADR-007 §2.4 profile fields (TER-37/42): NULL in every page version written
 * before them; an absent value keeps the digest those versions were approved with. */
export const profileFields = ['profileDefinition', 'profileVersion', 'profileData']

/** Digest of the approved native version. Pure: shared by the editorial command
 * and the public projections, and unit-testable without Payload. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]))
  return value
}
export function fingerprint(version: object, fields: readonly string[], site: number, kind?: 'taxonomy' | 'site-settings') {
  // Historical snapshots predate taxonomy assignments. Payload materializes absent hasMany values as [].
  // Settings snapshots approved before branding and submenus carry neither value.
  const settings = kind === 'site-settings'
  const digestFields = fields.filter(key => !(['categories', 'tags', 'relatedPages'].includes(key) && Array.isArray(Reflect.get(version, key)) && !Reflect.get(version, key).length) &&
    !(profileFields.includes(key) && Reflect.get(version, key) == null) &&
    !(kind === 'taxonomy' && taxonomyMetadata.includes(key) && Reflect.get(version, key) == null) &&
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
 * A revision that uses composition is digested with its values.
 *
 * The algorithm of each revision is persisted with its evidence
 * (`editorial_revisions.fingerprint_algorithm`; rows written before the column
 * read 'illapa-content/1') and selects the verifier: a version 1 revision only
 * verifies with neutral composition values, so a composition written later into
 * a legacy snapshot never inherits its approval. */
export const fingerprintAlgorithm = 'illapa-content/2'
export const fingerprintAlgorithms = ['illapa-content/1', 'illapa-content/2'] as const
const compositionKeys = ['instanceId', 'slot', 'placement', 'anchor', 'hidden']

/** Any non-neutral composition value (linked template or instance fields). */
export function hasComposition(version: object): boolean {
  if (Reflect.get(version, 'template') != null) return true
  const sections = Reflect.get(version, 'sections')
  return Array.isArray(sections) && sections.some(row => !!row && typeof row === 'object' && compositionKeys.some(key => {
    const item = (row as Record<string, unknown>)[key]
    return !(item == null || key === 'hidden' && item === false)
  }))
}

/** Verifies a native version against its revision evidence with the verifier of
 * the algorithm the revision was written with. */
export function verifiesFingerprint(version: object, fields: readonly string[], site: number, evidence: { content_hash?: string | null; fingerprint_algorithm?: string | null } | undefined, kind?: 'taxonomy' | 'site-settings') {
  if (!evidence?.content_hash) return false
  const algorithm = evidence.fingerprint_algorithm ?? 'illapa-content/1'
  if (algorithm === 'illapa-content/1') { if (hasComposition(version)) return false }
  else if (algorithm !== 'illapa-content/2') return false
  return fingerprint(version, fields, site, kind) === evidence.content_hash
}

function withoutAbsentComposition(rows: unknown) {
  if (!Array.isArray(rows)) return rows
  return rows.map(row => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return row
    return Object.fromEntries(Object.entries(row as Record<string, unknown>).filter(([key, item]) =>
      !(compositionKeys.includes(key) && (item == null || key === 'hidden' && item === false)) &&
      // E adds nullable metadata; the original catalog has always been v1.
      !(key === 'schemaVersion' && (item == null || item === 1)) &&
      !(['source', 'externalUrl', 'alt', 'license', 'credit'].includes(key) && item == null)))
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
