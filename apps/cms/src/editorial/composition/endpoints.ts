import { APIError, type PayloadRequest } from 'payload'
import { preauthenticate, requireEditorialIdentity } from '../authority.ts'
import { readTemplateAuthority, templateAbilities, templateCapabilities } from '../templateAuthority.ts'
import { isTemplateStructure, slotTypeLabel, templateModes, templateSlotTypes, type TemplateSlot, type TemplateStructure } from './model.ts'
import { publications, templateImpact, type DB } from './store.ts'
import { impactMedia } from './impactMedia.ts'
import { pendingPromotions } from './templates.ts'

/** TER-46/47 · Read endpoints of the templates module. Workspace, history and
 * impact are global and readable with ANY template capability (R2-4: whoever
 * reviews or publishes reads what they decide on, without gaining edition);
 * page sources for derivation and promotion need the authoring capability. The
 * catalog of published templates is readable by whoever can read pages of a
 * site (editors link pages to it; reviewers and publishers read the composition
 * of the page they decide on). Nothing here writes.
 *
 * Lists are searched and paginated (`q`, `offset`, `pageSize` rows plus `more`);
 * the selected template, page or linked template is always read by its ID, so
 * nothing the editor works on depends on being in the first page of a list. */

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const params = (req: PayloadRequest) => new URL(req.url || '', 'http://localhost').searchParams
const positive = (value: string | null) => value && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : null
const db = (req: PayloadRequest) => req.payload.db.drizzle as unknown as DB
export const pageSize = 50
/** Search text and offset of a list request: bounded, never interpreted as SQL. */
function listQuery(req: PayloadRequest) {
  const query = params(req)
  const q = (query.get('q') ?? '').trim().slice(0, 100)
  const offset = Math.min(Number(positive(query.get('offset')) ?? 0), 100000)
  return { pattern: q ? `%${q.replace(/[\\%_]/g, char => `\\${char}`)}%` : null, offset }
}
const page = <T>(rows: T[]) => ({ rows: rows.slice(0, pageSize), more: rows.length > pageSize })

async function guarded(req: PayloadRequest, work: () => Promise<Response>) {
  try { return await work() } catch (error) {
    if (error instanceof APIError) return json({ errors: [{ message: error.status === 403 ? 'Sin autoridad global sobre plantillas.' : error.message }] }, error.status)
    req.payload.logger.error({ event: 'templates_read_failed' }, 'No se pudo leer el módulo de plantillas')
    return json({ errors: [{ message: 'No se pudo leer el módulo de plantillas.' }] }, 503)
  }
}

/** Short editor-facing summary of an instance (never the whole data). */
export function instanceSummary(row: Record<string, unknown>): string {
  for (const key of ['heading', 'text', 'caption', 'title']) if (typeof row[key] === 'string' && (row[key] as string).trim()) return (row[key] as string).trim().slice(0, 120)
  for (const key of ['items', 'stages', 'rows']) if (Array.isArray(row[key])) return `${(row[key] as unknown[]).length} elementos`
  return ''
}

export function templateWorkspace(req: PayloadRequest) {
  return guarded(req, async () => {
    const actor = await readTemplateAuthority(req)
    const can = await templateAbilities(req, actor)
    const pool = req.payload.db.pool
    const { pattern, offset } = listQuery(req)
    const review = params(req).get('vista') === 'revision'
    if (review && !can.review && !can.publish) throw new APIError('Sin autoridad para revisar o publicar plantillas', 403)
    const list = page((await pool.query(`SELECT t.id, t.title, t.mode::text AS mode, r.revision, r.state, r.author_id,
      (SELECT max(version) FROM template_publications p WHERE p.template_id = t.id) AS published_version,
      (SELECT count(DISTINCT page_id)::integer FROM template_page_links l WHERE l.template_id = t.id) AS pages
      FROM templates t JOIN template_resources r ON r.template_id = t.id
      WHERE ($1::text IS NULL OR t.title ILIKE $1) AND (NOT $4::boolean OR r.state IN ('in-review', 'approved'))
      ORDER BY t.title, t.id LIMIT $2 OFFSET $3`, [pattern, pageSize + 1, offset, review])).rows)
    const base = { actor, can, templates: list.rows, more: list.more, offset, modes: templateModes,
      slotTypes: templateSlotTypes.map(value => ({ value, label: slotTypeLabel(value) })) }
    const id = positive(params(req).get('id'))
    if (!id) return json(base)
    const resource = (await pool.query(`SELECT r.revision, r.state, r.author_id, v.structure, v.structure_hash, v.title, v.description, v.author_id AS revision_author, v.origin
      FROM template_resources r JOIN template_revisions v ON v.template_id = r.template_id AND v.revision = r.revision WHERE r.template_id = $1`, [id])).rows[0]
    if (!resource || !isTemplateStructure(resource.structure)) throw new APIError('Plantilla no disponible', 404)
    const all = await publications(db(req), id)
    const events = await pool.query(`SELECT e.id, e.revision, e.actor_id, u.email AS actor, e.action, e.mode, e.detail, e.occurred_at
      FROM template_events e JOIN users u ON u.id = e.actor_id WHERE e.template_id = $1 ORDER BY e.id DESC LIMIT 100`, [id])
    const promotions = await pool.query(`SELECT p.slot_id, p.source_page, s.site_id AS source_site, p.source_instance, p.source_version, p.revision, p.prepared_by, p.prepared_at
      FROM template_promotions p JOIN sites s ON s.id = p.source_site WHERE p.template_id = $1 ORDER BY p.id DESC LIMIT 100`, [id])
    const draft = resource.structure as TemplateStructure
    // Every identity this template knew (any revision) and the draft no longer
    // has: candidates to restore with the same identity, type and provenance.
    const restorable = new Map<string, TemplateSlot>()
    for (const row of (await pool.query(`SELECT structure FROM template_revisions WHERE template_id = $1 ORDER BY revision`, [id])).rows) {
      if (isTemplateStructure(row.structure)) for (const slot of row.structure.slots) if (!draft.slots.some(item => item.slotId === slot.slotId)) restorable.set(slot.slotId, slot)
    }
    // The impact may fail on its own (e.g. more linked revisions than it can
    // evaluate): the editor and its history stay available, publication does not.
    let impact = null, impactError: string | null = null
    try { impact = await templateImpact(db(req), id, draft, resource.structure_hash, impactMedia(req, db(req))) } catch (error) {
      if (!(error instanceof APIError)) throw error
      impactError = error.message
    }
    return json({ ...base, selected: { id, revision: resource.revision, state: resource.state, author: resource.revision_author, origin: resource.origin,
      title: resource.title, description: resource.description, structure: draft, impact, impactError, events: events.rows, promotions: promotions.rows,
      pending: await pendingPromotions(db(req), id, draft),
      restorable: [...restorable.values()],
      publications: all.map(item => ({ version: item.version, revision: item.revision, mode: item.mode, title: item.title, publisher: item.publisher_id,
        approver: item.approver_id, publishedAt: item.published_at, structure: item.structure })) } })
  })
}

/** Sites, pages (searched, paginated) and the components of one page, for
 * derivation and promotion. The selected page is read by ID in its site. */
export function templateSources(req: PayloadRequest) {
  return guarded(req, async () => {
    await readTemplateAuthority(req, 'promote')
    const pool = req.payload.db.pool
    const query = params(req)
    const sites = (await pool.query(`SELECT site_id, name, status::text AS status FROM sites ORDER BY site_id`)).rows
    const siteId = query.get('siteId')
    if (!siteId) return json({ sites })
    if (!sites.some(site => site.site_id === siteId)) throw new APIError('Sitio no disponible', 404)
    const { pattern, offset } = listQuery(req)
    const free = query.get('free') === '1'
    const list = page((await pool.query(`SELECT p.id, p.title, p.template_id FROM pages p JOIN sites s ON s.id = p.site_id
      WHERE s.site_id = $1 AND ($2::text IS NULL OR p.title ILIKE $2) AND (NOT $3 OR p.template_id IS NULL)
      ORDER BY p.title, p.id LIMIT $4 OFFSET $5`, [siteId, pattern, free, pageSize + 1, offset])).rows)
    const pageId = positive(query.get('pageId'))
    if (!pageId) return json({ sites, pages: list.rows, more: list.more, offset })
    const owned = (await pool.query(`SELECT p.id, p.title, p.template_id FROM pages p JOIN sites s ON s.id = p.site_id WHERE s.site_id = $1 AND p.id = $2`, [siteId, pageId])).rows[0]
    if (!owned) throw new APIError('Página no disponible en ese sitio', 404)
    const doc = await req.payload.findByID({ collection: 'pages', id: pageId, req, overrideAccess: true, draft: true, depth: 0 }) as unknown as Record<string, unknown>
    const sections = Array.isArray(doc.sections) ? doc.sections as Record<string, unknown>[] : []
    return json({ sites, pages: list.rows, more: list.more, offset, selectedPage: owned, page: { id: String(pageId), title: doc.title, template: doc.template ?? null,
      components: sections.map((row, index) => ({ index, instanceId: row.instanceId ?? null, type: row.blockType, label: slotTypeLabel(String(row.blockType)),
        slot: row.slot ?? null, placement: row.placement ?? null, anchor: row.anchor ?? null, hidden: row.hidden === true, summary: instanceSummary(row) })) } })
  })
}

/** Published templates, for linking pages (any live editorial membership).
 * `?id=` returns that template alone (the one a page links), whatever its place
 * in the searched, paginated list. */
export function templateCatalog(req: PayloadRequest) {
  return guarded(req, async () => {
    await preauthenticate(req)
    const user = requireEditorialIdentity(req)
    const pool = req.payload.db.pool
    const allowed = await pool.query(`SELECT 1 FROM users u WHERE u.id = $1 AND (u.lock_until IS NULL OR u.lock_until <= CURRENT_TIMESTAMP)
      AND (EXISTS (SELECT 1 FROM unnest($2::text[]) c WHERE illapa_has_global_capability(u.id, c))
        OR EXISTS (SELECT 1 FROM sites s WHERE s.status <> 'archived' AND illapa_has_site_capability(u.id, s.id, 'pages.read')))`, [user, [...templateCapabilities]])
    if (!allowed.rows.length) throw new APIError('Sin acceso editorial', 403)
    const query = params(req)
    const only = positive(query.get('id'))
    const { pattern, offset } = listQuery(req)
    const list = page((await pool.query(`SELECT * FROM (SELECT DISTINCT ON (template_id) template_id, version, title, structure FROM template_publications
      WHERE ($1::integer IS NULL OR template_id = $1) ORDER BY template_id, version DESC) latest
      WHERE ($2::text IS NULL OR title ILIKE $2) ORDER BY title, template_id LIMIT $3 OFFSET $4`, [only, only ? null : pattern, pageSize + 1, only ? 0 : offset])).rows)
    const known = await pool.query(`SELECT template_id, structure FROM template_publications WHERE template_id = ANY($1::integer[])`, [list.rows.map(row => row.template_id)])
    // Provenance of a promoted or derived slot is disclosed only for the page
    // being read, and only to someone who can read pages of that page's site.
    const pageId = positive(query.get('pageId'))
    const ownPage = pageId && (await pool.query(`SELECT 1 FROM editorial_resources r JOIN sites s ON s.id = r.site_id
      WHERE r.collection = 'pages' AND r.document_id = $1 AND s.status <> 'archived' AND illapa_has_site_capability($2, r.site_id, 'pages.read')`, [String(pageId), user])).rows.length ? String(pageId) : null
    const templates = list.rows.filter(row => isTemplateStructure(row.structure)).map(row => {
      const structure = row.structure as TemplateStructure
      const history = new Map<string, { slotId: string; type: string; label: string }>()
      for (const item of known.rows) if (item.template_id === row.template_id && isTemplateStructure(item.structure)) {
        for (const slot of (item.structure as TemplateStructure).slots) history.set(slot.slotId, { slotId: slot.slotId, type: slot.type, label: slot.label })
      }
      return { id: String(row.template_id), title: row.title, version: Number(row.version), mode: structure.mode,
        slots: structure.slots.map(slot => ({ slotId: slot.slotId, type: slot.type, label: slot.label, schemaVersion: slot.schemaVersion, ...(slot.source && slot.source.page === ownPage ? { source: { page: slot.source.page, instance: slot.source.instance } } : {}) })),
        known: [...history.values()] }
    })
    if (only) return json({ template: templates[0] ?? null })
    return json({ templates, more: list.more, offset })
  })
}
