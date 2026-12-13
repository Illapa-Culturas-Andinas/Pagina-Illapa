import { createHash } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import { canonicalJSON, isStableId, isTemplateStructure, slotTypeLabel, type TemplateMode, type TemplateStructure } from './model.ts'
import { blockingIssues, effectiveIndexes, incompatibleIssues, instanceSchemaVersion, resolveComposition, type Issue, type Resolution } from './resolve.ts'

/** TER-46/47 · Persistence of template publications, the page ↔ template ledger
 * and the impact of publishing a template revision. */

export type DB = { execute: <T extends Record<string, unknown> = Record<string, unknown>>(query: ReturnType<typeof sql>) => Promise<{ rows: T[] }> }
export type Publication = { version: number; revision: number; structure: TemplateStructure; structure_hash: string; title: string
  mode: 'approved' | 'direct'; publisher_id: number; approver_id: number | null; impact_hash: string; published_at: string }

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

function verified(row: Publication): Publication {
  if (!isTemplateStructure(row.structure)) throw new APIError('Publicación de plantilla no válida', 503)
  return { ...row, version: Number(row.version), revision: Number(row.revision) }
}

/** All publications of a template, oldest first. Immutable rows (DB trigger). */
export async function publications(db: DB, template: number): Promise<Publication[]> {
  const { rows } = await db.execute<Publication>(sql`SELECT version, revision, structure, structure_hash, title, mode, publisher_id, approver_id,
    impact_hash, published_at::text AS published_at FROM template_publications WHERE template_id = ${template} ORDER BY version`)
  return rows.map(verified)
}

export async function latestPublication(db: DB, template: number): Promise<Publication | null> {
  const { rows: [row] } = await db.execute<Publication>(sql`SELECT version, revision, structure, structure_hash, title, mode, publisher_id, approver_id,
    impact_hash, published_at::text AS published_at FROM template_publications WHERE template_id = ${template} ORDER BY version DESC LIMIT 1`)
  return row ? verified(row) : null
}

/** SHA-256 of the structure exactly as PostgreSQL stores it (jsonb text), the
 * digest the database recomputes in its CHECK and attestation guard. */
export async function structureDigest(db: DB, structure: TemplateStructure): Promise<string> {
  const { rows: [row] } = await db.execute<{ hash: string }>(sql`SELECT encode(sha256(convert_to(${JSON.stringify(structure)}::jsonb::text, 'UTF8')), 'hex') AS hash`)
  return row.hash
}

/** What a page revision holds for template composition: its instances in stored
 * order, with exactly the values the matcher reads (resolve.ts). Recorded per
 * page and revision slot ('draft' = the working revision, 'published' = the
 * published one) for impact analysis. PostgreSQL recomputes this value from the
 * attested native version (`illapa_page_version_usage`) and refuses any other. */
export type UsageRow = { instanceId: string | null; blockType: string; schemaVersion: number; slot: string | null; placement: string | null; anchor: string | null; hidden: boolean }
export type PageUsage = { instances: UsageRow[] }
export function pageUsage(sections: unknown): PageUsage {
  const rows = Array.isArray(sections) ? sections.filter(record) : []
  const value = (item: unknown) => typeof item === 'string' && item !== '' ? item : null
  return { instances: rows.map(row => ({ instanceId: value(row.instanceId), blockType: String(row.blockType), schemaVersion: instanceSchemaVersion(row), slot: value(row.slot),
    placement: value(row.placement), anchor: value(row.anchor), hidden: row.hidden === true })) }
}
const usageRows = (usage: unknown): UsageRow[] => record(usage) && Array.isArray(usage.instances) ? usage.instances.filter(record) as UsageRow[] : []

/** Keeps the ledger in step with the page revision `version` written or
 * published in this transaction (deferred DB guard: the attested revision or
 * publication of that page, version and site, and the usage of that version). */
export async function saveTemplateLink(db: DB, page: string, slot: 'draft' | 'published', site: number, version: string, template: number | null, sections: unknown) {
  await db.execute(sql`DELETE FROM template_page_links WHERE page_id = ${page} AND slot = ${slot}`)
  if (template === null) return
  await db.execute(sql`INSERT INTO template_page_links (collection, page_id, slot, site_id, version_id, template_id, usage)
    VALUES ('pages', ${page}, ${slot}, ${site}, ${version}, ${template}, ${JSON.stringify(pageUsage(sections))}::jsonb)`)
}

const issueText: Record<string, string> = {
  'anchor-missing': 'su componente de referencia ya no existe en la plantilla publicada; elija otra posición',
  'fixed-template': 'la plantilla es fija y no admite componentes locales visibles; ocúltelo o desvincule la plantilla',
  'type-mismatch': 'su tipo o versión de esquema no coincide con el del componente de la plantilla',
  'duplicate-slot': 'otro componente ya ocupa el mismo componente de la plantilla',
}

/** Page-side checks of a linked template, from the page workflow (create, edit,
 * submit, approve, publish) through editorial/content.ts. The template must be
 * published. Slot data may name a slot of some publication of this template
 * with the same type, or retained data of another template (M1: switching
 * templates keeps the former data inactive, never refused): a slot of a
 * publication of any template, with that type. Before review and approval the
 * effective composition must have no blocking issue. */
export async function checkPageTemplate(db: DB, input: { template: number; page: string | null; sections: unknown; complete: boolean; publishing: boolean }) {
  const all = await publications(db, input.template)
  const latest = all.at(-1)
  if (!latest) throw new APIError('La plantilla seleccionada no está publicada.', 400)
  const known = new Map<string, string>()
  for (const publication of all) for (const slot of publication.structure.slots) known.set(slot.slotId, slot.type)
  const claims = pageUsage(input.sections).instances.filter(item => item.slot !== null) as (UsageRow & { slot: string })[]
  const refuse = () => { throw new APIError('Un componente de la página no corresponde a ningún componente publicado de una plantilla con ese tipo.', 400) }
  if (claims.some(claim => !isStableId(claim.slot) || known.has(claim.slot) && known.get(claim.slot) !== claim.blockType)) refuse()
  const foreign = claims.filter(claim => !known.has(claim.slot))
  if (foreign.length) {
    const { rows } = await db.execute<{ slot_id: string; type: string }>(sql`SELECT DISTINCT s.slot->>'slotId' AS slot_id, s.slot->>'type' AS type
      FROM template_publications p CROSS JOIN LATERAL jsonb_array_elements(p.structure->'slots') s(slot)
      WHERE s.slot->>'slotId' IN (${sql.join(foreign.map(claim => sql`${claim.slot}`), sql`,`)})`)
    if (foreign.some(claim => !rows.some(row => row.slot_id === claim.slot && row.type === claim.blockType))) refuse()
  }
  if (!input.complete || input.publishing) return latest
  const resolution = resolveComposition({ pageId: input.page, sections: input.sections, template: { id: String(input.template), version: latest.version, structure: latest.structure } })
  const blocking = resolution.issues.filter(item => blockingIssues.includes(item.kind) && !item.hidden)
  if (blocking.length) throw new APIError('Resuelva la composición antes de continuar: ' + blocking.map(describeIssue).join('; ') + '.', 409)
  return latest
}

/** Native positions of the components a page revision publishes: the same
 * resolution as the public read, with the latest publication of its template.
 * Everything else (hidden, retired, inactive) is retained editorial data. */
export async function effectiveSections(db: DB, page: string | null, template: unknown, sections: unknown): Promise<Set<number>> {
  const id = typeof template === 'number' ? template : typeof template === 'string' && /^[1-9]\d{0,9}$/.test(template) ? Number(template) : null
  const latest = id ? await latestPublication(db, id) : null
  return effectiveIndexes(resolveComposition({ pageId: page, sections, template: latest ? { id: String(id), version: latest.version, structure: latest.structure } : null }))
}

/** Media a reactivated component needs that the public read would not find
 * (withdrawn, unpublished, of another kind or another site): the instances of the
 * approved snapshot that the candidate makes effective, by the read's own image
 * table. A medium the page already needed under the current publication is not
 * attributed to the candidate (that page is already unavailable). */
async function reactivatedMedia(pages: { page: PageRef; site: number; version: string; was: Resolution; will: Resolution }[], media: ImpactMedia) {
  const result: Impact['unavailableMedia'] = []
  const policyConflicts: Impact['policyConflicts'] = []
  if (!pages.length) return { unavailableMedia: result, policyConflicts }
  const snapshots = await media.versions([...new Set(pages.map(item => item.version))])
  const pending: { page: PageRef; site: number; instance: string; slotId: string | null; ids: (string | null)[] }[] = []
  for (const item of pages) {
    const snapshot = snapshots.get(item.version)
    const sections = Array.isArray(snapshot?.sections) ? snapshot.sections as Record<string, unknown>[] : null
    const ids = (index: number) => {
      const row = sections?.[index]
      try { return row ? media.imageIds(row) : [null] } catch { return [null] }
    }
    const already = new Set(item.was.entries.flatMap(entry => ids(entry.index)))
    const before = effectiveIndexes(item.was)
    if (media.validate && snapshot) {
      const message = await media.validate(snapshot, item.site, new Set(item.will.entries.filter(entry => !before.has(entry.index)).map(entry => entry.index)))
      if (message) policyConflicts.push({ page: item.page, message })
    }
    for (const entry of item.will.entries) {
      if (before.has(entry.index) || !media.hasImages(entry.row.blockType)) continue
      // The ledger usage and the snapshot must describe the same instance.
      const same = sections?.[entry.index] && (sections[entry.index].instanceId ?? null) === (entry.row.instanceId ?? null)
      pending.push({ page: item.page, site: item.site, instance: entry.instanceId, slotId: entry.slotId ?? null,
        ids: same ? ids(entry.index).filter(value => value === null || !already.has(value)) : [null] })
    }
  }
  const bySite = new Map<number, Set<string>>()
  for (const item of pending) for (const value of item.ids) if (value !== null) bySite.set(item.site, (bySite.get(item.site) ?? new Set()).add(value))
  const found = new Map<number, Map<string, { kind: string }>>()
  for (const [site, ids] of [...bySite].sort(([a], [b]) => a - b)) found.set(site, await media.available(site, [...ids].sort()))
  for (const item of pending) {
    const missing = item.ids.filter(value => value === null || found.get(item.site)?.get(value)?.kind !== 'image').map(value => value ?? '?')
    if (missing.length) result.push({ page: item.page, instance: item.instance, slotId: item.slotId, media: [...new Set(missing)] })
  }
  return { unavailableMedia: result, policyConflicts }
}

export function describeIssue(item: Issue) {
  return `componente ${item.index + 1}: ${issueText[item.kind] ?? item.kind}`
}

export type PageRef = { pageId: string; siteId: string; title: string; revision: 'draft' | 'published' }
export type Impact = {
  template: number
  fromVersion: number | null
  fromMode: TemplateMode | null
  toMode: TemplateMode
  structureHash: string
  added: { slotId: string; type: string; label: string }[]
  removed: { slotId: string; type: string; label: string; pages: PageRef[] }[]
  reordered: boolean
  pages: PageRef[]
  sites: { siteId: string; name: string; pages: number }[]
  adopted: { page: PageRef; slotId: string; instance: string }[]
  anchorConflicts: { page: PageRef; instance: string | null; anchor: string | null; hidden: boolean }[]
  fixedLocals: { page: PageRef; instance: string | null; hidden: boolean }[]
  incompatible: { page: PageRef; slotId: string; instance: string; kind: string; expected: string; found: string }[]
  /** R2-1: components the candidate makes effective again (restored slot,
   * recovered anchor, fixed → flexible) on a PUBLISHED page revision whose
   * governed media is not available to the public read: publishing would take
   * that page down (404). Blocks the publication like `incompatible`. */
  unavailableMedia: { page: PageRef; instance: string; slotId: string | null; media: string[] }[]
  policyConflicts: { page: PageRef; message: string }[]
  hash: string
}

/** How the impact checks the media of components that become effective again.
 * Injected (editorial/composition/impactMedia.ts) so the rules are the public
 * read's own: `imageIds` is the v2 projection table (public/v2.ts) and
 * `available` the public media view (public/media.ts). `available` runs under a
 * FOR SHARE lock of those media rows inside the publication transaction, so a
 * withdrawal cannot interleave between this check and the commit. */
export type ImpactMedia = {
  validate?: (snapshot: Record<string, unknown>, site: number, effective: ReadonlySet<number>) => Promise<string | null>
  hasImages: (blockType: unknown) => boolean
  imageIds: (row: Record<string, unknown>) => (string | null)[]
  versions: (ids: string[]) => Promise<Map<string, Record<string, unknown>>>
  available: (site: number, ids: string[]) => Promise<Map<string, { kind: string }>>
}

export const impactLimit = 5000

/** Impact of publishing `candidate` over the current publication, across every
 * linked page of every site (draft and published revisions). Each page revision
 * is resolved with `resolveComposition` (the read-time matcher) against the
 * current and the candidate structure, so the impact cannot announce what the
 * read would not do. A conflict the candidate introduces on an instance
 * (type/version mismatch, double occupation of a slot) would make it disappear
 * from that page: it is `incompatible` and blocks the publication.
 * Deterministic; its digest binds a publication to the impact the publisher
 * reviewed. */
export async function templateImpact(db: DB, template: number, candidate: TemplateStructure, candidateHash: string, media: ImpactMedia): Promise<Impact> {
  const current = await latestPublication(db, template)
  const { rows } = await db.execute<{ page_id: string; revision: 'draft' | 'published'; usage: unknown; site_key: string; site_name: string; title: string | null; site: number; version_id: string }>(sql`
    SELECT l.page_id, l.slot AS revision, l.usage, s.site_id AS site_key, s.name AS site_name, p.title, l.site_id AS site, l.version_id
    FROM template_page_links l JOIN sites s ON s.id = l.site_id LEFT JOIN pages p ON p.id::text = l.page_id
    WHERE l.template_id = ${template} ORDER BY s.site_id, l.page_id::bigint, l.slot LIMIT ${impactLimit + 1}`)
  if (rows.length > impactLimit) throw new APIError(`La plantilla tiene más de ${impactLimit} revisiones de página vinculadas; el impacto no puede evaluarse de forma completa.`, 409)
  const next = new Map(candidate.slots.map(slot => [slot.slotId, slot]))
  const before = current?.structure.slots ?? []
  const impact: Omit<Impact, 'hash'> = {
    template, fromVersion: current?.version ?? null, fromMode: current?.structure.mode ?? null, toMode: candidate.mode, structureHash: candidateHash,
    added: candidate.slots.filter(slot => !before.some(old => old.slotId === slot.slotId)).map(slot => ({ slotId: slot.slotId, type: slot.type, label: slot.label })),
    removed: before.filter(slot => !next.has(slot.slotId)).map(slot => ({ slotId: slot.slotId, type: slot.type, label: slot.label, pages: [] as PageRef[] })),
    reordered: before.filter(slot => next.has(slot.slotId)).map(slot => slot.slotId).join() !== candidate.slots.filter(slot => before.some(old => old.slotId === slot.slotId)).map(slot => slot.slotId).join(),
    pages: [], sites: [], adopted: [], anchorConflicts: [], fixedLocals: [], incompatible: [], unavailableMedia: [], policyConflicts: [],
  }
  // R2-1: published revisions where a component with governed images becomes effective.
  const reactivated: { page: PageRef; site: number; version: string; was: Resolution; will: Resolution }[] = []
  const sites = new Map<string, { siteId: string; name: string; pages: Set<string> }>()
  const issueKey = (item: Issue) => `${item.kind}:${item.index}:${item.slotId ?? ''}`
  for (const row of rows) {
    const page: PageRef = { pageId: row.page_id, siteId: row.site_key, title: row.title ?? `#${row.page_id}`, revision: row.revision }
    impact.pages.push(page)
    const site = sites.get(row.site_key) ?? { siteId: row.site_key, name: row.site_name, pages: new Set() }
    site.pages.add(row.page_id); sites.set(row.site_key, site)
    const sections = usageRows(row.usage)
    const resolve = (structure: TemplateStructure | null): Resolution => resolveComposition({ pageId: row.page_id, sections,
      template: structure ? { id: String(template), version: 0, structure } : null })
    const was = resolve(current?.structure ?? null), will = resolve(candidate)
    const before = effectiveIndexes(was)
    if (row.revision === 'published' && will.entries.some(entry => !before.has(entry.index))) {
      reactivated.push({ page, site: Number(row.site), version: String(row.version_id), was, will })
    }
    for (const removed of impact.removed) if (was.slots.some(slot => slot.slotId === removed.slotId && slot.index !== undefined)) removed.pages.push(page)
    for (const slot of will.slots) {
      if (slot.via === 'source' && slot.state !== 'mismatch' && !was.slots.some(old => old.slotId === slot.slotId && old.via === 'source')) impact.adopted.push({ page, slotId: slot.slotId, instance: slot.instanceId! })
    }
    const known = new Set(was.issues.map(issueKey))
    for (const item of will.issues) {
      const instance = sections[item.index]?.instanceId ?? null
      if (item.kind === 'anchor-missing') impact.anchorConflicts.push({ page, instance, anchor: item.slotId ?? null, hidden: item.hidden })
      else if (item.kind === 'fixed-template') impact.fixedLocals.push({ page, instance, hidden: item.hidden })
      else if (incompatibleIssues.includes(item.kind) && !(item.kind === 'duplicate-slot' && item.hidden) && !known.has(issueKey(item))) {
        const slot = next.get(item.slotId ?? '')
        const found = sections[item.index]
        impact.incompatible.push({ page, slotId: item.slotId ?? '', instance: item.instanceId, kind: item.kind,
          expected: slot ? `${slotTypeLabel(slot.type)} v${slot.schemaVersion}` : '',
          found: item.kind === 'duplicate-slot' ? 'otra instancia ya ocupa el componente' : `${slotTypeLabel(String(found?.blockType))} v${instanceSchemaVersion(found ?? {})}` })
      }
    }
  }
  impact.sites = [...sites.values()].map(site => ({ siteId: site.siteId, name: site.name, pages: site.pages.size }))
  Object.assign(impact, await reactivatedMedia(reactivated, media))
  // Titles are informative; the digest binds identities, revisions and effects.
  const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
    : record(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'title' && key !== 'name' && key !== 'label').map(([key, item]) => [key, strip(item)])) : value
  return { ...impact, hash: createHash('sha256').update(canonicalJSON(strip(impact))).digest('hex') }
}
