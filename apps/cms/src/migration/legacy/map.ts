import { builtinProfiles, type BuiltinProfileId, type ProfileField } from '../../profiles/model.ts'

/** ADR-007 M2 (TER-37/38): the pure correspondence between a document of the
 * former collections and a unified page with its profile, in both directions.
 *
 * - `pageFromLegacy`: content of the page that replaces an approved legacy
 *   snapshot. Common fields keep their values; specialised fields move to
 *   `profileData` under the same keys; references to other former documents
 *   (relations, highlights, contextual links, Lexical links, destination parent)
 *   are rewritten to the pages that replace them; media references, categories
 *   and tags are kept as they are (same site, same identities).
 * - `legacyView`: the legacy-shaped data of a migrated page snapshot, for the
 *   frozen public contract v1 (compatibility projection). References to pages
 *   that replace former documents are read back under the former identity.
 *
 * The legacy snapshot is never modified: the copy is a new page version with
 * its own digest; the original evidence remains. */

export const legacyCollections = ['tours', 'destinations', 'experiences', 'articles'] as const
export type LegacyCollection = typeof legacyCollections[number]
export const isLegacyCollection = (value: unknown): value is LegacyCollection =>
  typeof value === 'string' && (legacyCollections as readonly string[]).includes(value)

export const legacyProfile: Readonly<Record<LegacyCollection, BuiltinProfileId>> = {
  tours: 'tour', destinations: 'destination', experiences: 'experience', articles: 'article',
}

/** Page that replaces a former document, or null when it has none (yet). */
export type PageOf = (collection: LegacyCollection, id: string) => number | null
/** Former identity of a page that replaces a former document. */
export type LegacyOf = (pageId: string) => { collection: LegacyCollection; id: string } | null

export class LegacyMappingError extends Error {}

type Row = Record<string, unknown>
const record = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value)
const rows = (value: unknown): Row[] => Array.isArray(value) ? value.filter(record) : []
const idOf = (value: unknown): string | null => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value)
  : typeof value === 'string' && /^[1-9][0-9]*$/.test(value) ? value : record(value) && 'id' in value ? idOf(value.id) : null
const withoutId = (row: Row): Row => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'id'))

function page(collection: string, id: unknown, pageOf: PageOf): number {
  const target = idOf(id)
  if (!target || !isLegacyCollection(collection)) throw new LegacyMappingError(`Referencia no válida: ${collection}`)
  const mapped = pageOf(collection, target)
  if (mapped === null) throw new LegacyMappingError(`${collection} #${target} no tiene página de destino`)
  return mapped
}

/** A polymorphic reference `{ relationTo, value }`; references to former documents become pages. */
export function remapReference(value: unknown, pageOf: PageOf): unknown {
  if (!record(value) || typeof value.relationTo !== 'string') return value
  return isLegacyCollection(value.relationTo) ? { relationTo: 'pages', value: page(value.relationTo, value.value, pageOf) } : { relationTo: value.relationTo, value: value.value }
}

/** Deep copy of a Lexical document whose internal links to former documents point to their pages. */
export function remapLexical(value: unknown, pageOf: PageOf): unknown {
  if (Array.isArray(value)) return value.map(item => remapLexical(item, pageOf))
  if (!record(value)) return value
  const copy: Row = {}
  for (const [key, item] of Object.entries(value)) copy[key] = remapLexical(item, pageOf)
  if (copy.type === 'link' && record(copy.fields) && record(copy.fields.doc)) {
    copy.fields = { ...copy.fields, doc: remapReference(copy.fields.doc, pageOf) }
  }
  return copy
}

function profileValue(field: ProfileField, value: unknown, pageOf: PageOf, collection: LegacyCollection): unknown {
  if (value == null) return undefined
  if (field.kind === 'list') return rows(value).map(row => Object.fromEntries(field.fields.flatMap(item =>
    row[item.key] == null ? [] : [[item.key, item.kind === 'rich' ? remapLexical(row[item.key], pageOf) : row[item.key]]])))
  if (field.kind === 'group') return record(value) ? Object.fromEntries(field.fields.flatMap(item => value[item.key] == null ? [] : [[item.key, value[item.key]]])) : undefined
  if (field.kind === 'rich') return remapLexical(value, pageOf)
  // Destinations: the parent destination becomes the page of that destination.
  if (field.kind === 'page') return page(collection, value, pageOf)
  return value
}

const relationOrder = (collection: LegacyCollection) => [...legacyCollections.filter(type => type !== collection), 'pages'] as const

/** Content of the page version that replaces one approved legacy snapshot. */
export function pageFromLegacy(collection: LegacyCollection, snapshot: Row, pageOf: PageOf): Row {
  const profile = builtinProfiles[legacyProfile[collection]]
  const profileData: Row = {}
  for (const field of profile.fields) {
    const value = profileValue(field, snapshot[field.key], pageOf, collection)
    if (value !== undefined && !(Array.isArray(value) && !value.length)) profileData[field.key] = value
  }
  const relatedPages = relationOrder(collection).flatMap(type => (Array.isArray(snapshot[type]) ? snapshot[type] as unknown[] : [])
    .map(value => type === 'pages' ? Number(idOf(value)) : page(type, value, pageOf)))
  return {
    title: snapshot.title, summary: snapshot.summary, body: remapLexical(snapshot.body, pageOf),
    pathname: snapshot.pathname, routeChange: record(snapshot.routeChange) ? withoutId(snapshot.routeChange) : snapshot.routeChange,
    seo: record(snapshot.seo) ? withoutId(snapshot.seo) : snapshot.seo,
    mediaReferences: rows(snapshot.mediaReferences).map(withoutId),
    contextualLinks: rows(snapshot.contextualLinks).map(row => ({ ...withoutId(row), target: remapReference(row.target, pageOf) })),
    highlights: rows(snapshot.highlights).map(row => ({ ...withoutId(row), target: remapReference(row.target, pageOf) })),
    categories: Array.isArray(snapshot.categories) ? snapshot.categories.map(value => Number(idOf(value))) : [],
    tags: Array.isArray(snapshot.tags) ? snapshot.tags.map(value => Number(idOf(value))) : [],
    relatedPages, pageKind: profile.pageKind, profileDefinition: null, profileVersion: profile.version,
    profileData: Object.keys(profileData).length ? profileData : null,
    slug: null, primaryCategory: null, template: null, sections: [],
  }
}

/** Legacy-shaped data of a migrated page snapshot for the v1 compatibility
 * projection. `parent` (destinations) stays the page identity: the route
 * registry is read with the native owner. */
export function legacyView(collection: LegacyCollection, snapshot: Row, legacyOf: LegacyOf): Row {
  const profile = builtinProfiles[legacyProfile[collection]]
  const data: Row = { ...snapshot }
  const values = record(snapshot.profileData) ? snapshot.profileData : {}
  for (const field of profile.fields) data[field.key] = values[field.key] ?? (field.kind === 'list' ? [] : field.kind === 'group' ? {} : null)
  for (const type of [...legacyCollections, 'pages'] as const) data[type] = []
  for (const value of Array.isArray(snapshot.relatedPages) ? snapshot.relatedPages : []) {
    const pageId = idOf(value)
    if (!pageId) continue
    const former = legacyOf(pageId)
    if (former) (data[former.collection] as number[]).push(Number(former.id))
    else (data.pages as number[]).push(Number(pageId))
  }
  return data
}
