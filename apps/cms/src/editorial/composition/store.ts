import { createHash } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import { acceptsSlotVersion, canonicalJSON, isSlotType, isStableId, isTemplateStructure, slotSchemaVersion, slotTypeLabel,
  type TemplateMode, type TemplateStructure } from './model.ts'
import { blockingIssues, resolveComposition, type Issue } from './resolve.ts'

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

/** What a page revision holds for its linked template: slot data and locals,
 * with their visibility. Recorded per page and revision slot ('draft' = the
 * working revision, 'published' = the published one) for impact analysis. */
export type PageUsage = {
  slots: { slot: string; type: string; schemaVersion: number; instance: string | null; hidden: boolean }[]
  locals: { instance: string | null; type: string; placement: string | null; anchor: string | null; hidden: boolean }[]
}
export function pageUsage(sections: unknown): PageUsage {
  const rows = Array.isArray(sections) ? sections.filter(record) : []
  const value = (item: unknown) => typeof item === 'string' && item !== '' ? item : null
  return {
    slots: rows.filter(row => value(row.slot)).map(row => ({ slot: String(row.slot), type: String(row.blockType),
      schemaVersion: isSlotType(row.blockType) ? slotSchemaVersion(row.blockType) : 1, instance: value(row.instanceId), hidden: row.hidden === true })),
    locals: rows.filter(row => !value(row.slot)).map(row => ({ instance: value(row.instanceId), type: String(row.blockType),
      placement: value(row.placement), anchor: value(row.anchor), hidden: row.hidden === true })),
  }
}

/** Keeps the ledger in step with the page revision written in this transaction
 * (deferred DB guard: an attested revision or publication of that page). */
export async function saveTemplateLink(db: DB, page: string, slot: 'draft' | 'published', site: number, template: number | null, sections: unknown) {
  await db.execute(sql`DELETE FROM template_page_links WHERE page_id = ${page} AND slot = ${slot}`)
  if (template === null) return
  await db.execute(sql`INSERT INTO template_page_links (collection, page_id, slot, site_id, template_id, usage)
    VALUES ('pages', ${page}, ${slot}, ${site}, ${template}, ${JSON.stringify(pageUsage(sections))}::jsonb)`)
}

const issueText: Record<string, string> = {
  'anchor-missing': 'su componente de referencia ya no existe en la plantilla publicada; elija otra posición',
  'fixed-template': 'la plantilla es fija y no admite componentes locales visibles; ocúltelo o desvincule la plantilla',
  'type-mismatch': 'su tipo no coincide con el del componente de la plantilla',
  'duplicate-slot': 'otro componente ya ocupa el mismo componente de la plantilla',
}

/** Page-side checks of a linked template, from the page workflow (create, edit,
 * submit, approve, publish) through editorial/content.ts. The template must be
 * published; slot data may only name slots of some publication of that template
 * with the same type (data of retired slots is kept, never refused). Before
 * review and approval the effective composition must have no blocking issue. */
export async function checkPageTemplate(db: DB, input: { template: number; page: string | null; sections: unknown; complete: boolean; publishing: boolean }) {
  const all = await publications(db, input.template)
  const latest = all.at(-1)
  if (!latest) throw new APIError('La plantilla seleccionada no está publicada.', 400)
  const known = new Map<string, string>()
  for (const publication of all) for (const slot of publication.structure.slots) known.set(slot.slotId, slot.type)
  for (const claim of pageUsage(input.sections).slots) {
    if (!isStableId(claim.slot) || known.get(claim.slot) !== claim.type) {
      throw new APIError('Un componente de la página no corresponde a ningún componente publicado de la plantilla con ese tipo.', 400)
    }
  }
  if (!input.complete || input.publishing) return latest
  const resolution = resolveComposition({ pageId: input.page, sections: input.sections, template: { id: String(input.template), version: latest.version, structure: latest.structure } })
  const blocking = resolution.issues.filter(item => blockingIssues.includes(item.kind) && !item.hidden)
  if (blocking.length) throw new APIError('Resuelva la composición antes de continuar: ' + blocking.map(describeIssue).join('; ') + '.', 409)
  return latest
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
  incompatible: { page: PageRef; slotId: string; expected: string; found: string }[]
  hash: string
}

const impactLimit = 5000

/** Impact of publishing `candidate` over the current publication, across every
 * linked page of every site (draft and published revisions). Deterministic; its
 * digest binds a publication to the impact the publisher reviewed. */
export async function templateImpact(db: DB, template: number, candidate: TemplateStructure, candidateHash: string): Promise<Impact> {
  const current = await latestPublication(db, template)
  const { rows } = await db.execute<{ page_id: string; revision: 'draft' | 'published'; usage: PageUsage; site_key: string; site_name: string; title: string | null }>(sql`
    SELECT l.page_id, l.slot AS revision, l.usage, s.site_id AS site_key, s.name AS site_name, p.title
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
    pages: [], sites: [], adopted: [], anchorConflicts: [], fixedLocals: [], incompatible: [],
  }
  const sites = new Map<string, { siteId: string; name: string; pages: Set<string> }>()
  for (const row of rows) {
    const page: PageRef = { pageId: row.page_id, siteId: row.site_key, title: row.title ?? `#${row.page_id}`, revision: row.revision }
    impact.pages.push(page)
    const site = sites.get(row.site_key) ?? { siteId: row.site_key, name: row.site_name, pages: new Set() }
    site.pages.add(row.page_id); sites.set(row.site_key, site)
    const usage: PageUsage = record(row.usage) ? row.usage as PageUsage : { slots: [], locals: [] }
    for (const claim of usage.slots ?? []) {
      const slot = next.get(claim.slot)
      if (slot && (slot.type !== claim.type || !isSlotType(slot.type) || !acceptsSlotVersion(slot.type, claim.schemaVersion) || claim.schemaVersion > slot.schemaVersion)) {
        impact.incompatible.push({ page, slotId: claim.slot, expected: `${slotTypeLabel(slot.type)} v${slot.schemaVersion}`, found: `${slotTypeLabel(claim.type)} v${claim.schemaVersion}` })
      }
      const removed = impact.removed.find(item => item.slotId === claim.slot)
      if (removed) removed.pages.push(page)
    }
    const adopted = new Set<string>()
    for (const slot of candidate.slots) {
      if (slot.source?.page !== row.page_id) continue
      const local = (usage.locals ?? []).find(item => item.instance === slot.source!.instance)
      if (local && !(usage.slots ?? []).some(claim => claim.slot === slot.slotId)) { impact.adopted.push({ page, slotId: slot.slotId, instance: local.instance! }); adopted.add(local.instance!) }
    }
    for (const local of usage.locals ?? []) {
      if (local.instance && adopted.has(local.instance)) continue
      if (candidate.mode === 'fixed') { impact.fixedLocals.push({ page, instance: local.instance, hidden: local.hidden }); continue }
      if ((local.placement === 'before' || local.placement === 'after') && (!local.anchor || !next.has(local.anchor))) {
        impact.anchorConflicts.push({ page, instance: local.instance, anchor: local.anchor, hidden: local.hidden })
      }
    }
  }
  impact.sites = [...sites.values()].map(site => ({ siteId: site.siteId, name: site.name, pages: site.pages.size }))
  // Titles are informative; the digest binds identities, revisions and effects.
  const strip = (value: unknown): unknown => Array.isArray(value) ? value.map(strip)
    : record(value) ? Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'title' && key !== 'name' && key !== 'label').map(([key, item]) => [key, strip(item)])) : value
  return { ...impact, hash: createHash('sha256').update(canonicalJSON(strip(impact))).digest('hex') }
}
