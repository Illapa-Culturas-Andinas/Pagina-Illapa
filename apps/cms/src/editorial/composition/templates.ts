import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import { APIError, createLocalReq, type PayloadRequest } from 'payload'
import { preauthenticate } from '../authority.ts'
import { verifiesFingerprint } from '../fingerprint.ts'
import { requireTemplateAuthority, type TemplateAction } from '../templateAuthority.ts'
import { attestTemplate, jsonbText } from './attestation.ts'
import { isSlotType, isStableId, isTemplateStructure, normalizeStructure, placements, slotSchemaVersion, slotTypeLabel, templateLimits, templateModes,
  type TemplateMode, type TemplateSlot, type TemplateStructure } from './model.ts'
import { resolveComposition } from './resolve.ts'
import { latestPublication, publications, structureDigest, templateImpact, type DB } from './store.ts'
import { impactMedia } from './impactMedia.ts'
import { invalidateTemplateCache } from '../../public/read-cache.ts'

/** TER-46/47 · The only write path of global templates: one transaction per
 * command, global authority re-read under the TER-8/9 lock, optimistic
 * concurrency by revision, attested immutable evidence and publications.
 *
 * States: draft → in-review → approved → published (rejected / return to draft).
 * Approval needs a reviewer other than the revision's author (ADR-006 baseline).
 * Publication of an approved revision records publisher and approver; a direct
 * publication (no review) is reserved to a global administrator and recorded as
 * `direct`. A revision that incorporates a pending promotion (a slot promoted
 * from a page and not yet in any publication) is published only with a current
 * independent approval, by someone other than who prepared the promotion.
 * Publishing never touches a page: pages pick up the new structure when they
 * are read (editorial/composition/resolve.ts). PostgreSQL enforces the same
 * rules (migration 20261205_232030_ter46_templates). */

const writes = new WeakSet<PayloadRequest>()
export const isTemplateWrite = (req: PayloadRequest) => writes.has(req)

type State = 'draft' | 'in-review' | 'approved' | 'published' | 'rejected'
type Resource = { template_id: number; revision: number; state: State; author_id: number }
type Revision = { revision: number; structure: TemplateStructure; structure_hash: string; title: string; description: string | null; author_id: number; origin: string }
type SlotInput = { slotId?: unknown; type?: unknown; label?: unknown }
export type TemplateResult = { id: string; revision: number; state: State; version?: number; slotId?: string; idempotent?: boolean; resumed?: boolean }

const actions = ['create', 'edit', 'submit', 'approve', 'reject', 'return', 'publish', 'restore', 'derive', 'promote'] as const
type Action = typeof actions[number]
const keys: Record<Action, string[]> = {
  create: ['content'], edit: ['id', 'expectedRevision', 'content'], submit: ['id', 'expectedRevision'], approve: ['id', 'expectedRevision'],
  reject: ['id', 'expectedRevision'], return: ['id', 'expectedRevision'], publish: ['id', 'expectedRevision', 'impactHash', 'direct'],
  restore: ['id', 'expectedRevision', 'version'], derive: ['siteId', 'pageId', 'title', 'mode'],
  promote: ['id', 'expectedRevision', 'siteId', 'pageId', 'instanceId', 'placement', 'anchor', 'label'],
}
const authority: Record<Action, TemplateAction> = { create: 'manage', edit: 'manage', submit: 'manage', approve: 'review', reject: 'review', return: 'review',
  restore: 'manage', derive: 'manage', publish: 'publish', promote: 'promote' }

function bad(message: string, status = 400): never { throw new APIError(message, status) }
const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : bad('Formato de comando no válido')
const integer = (value: unknown, name: string) => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : NaN
  return Number.isSafeInteger(number) && number > 0 ? number : bad(`${name} no válido`)
}
const cleanText = (value: unknown, max: number, name: string, required = true) => {
  if (value == null || value === '') return required ? bad(`${name} es obligatorio`) : null
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) || required && !value.trim()) bad(`${name} no válido`)
  return (value as string).trim()
}

/** Entry point of POST /api/templates/command. Owns its transaction. */
export async function templateCommand(incoming: PayloadRequest, input: unknown): Promise<TemplateResult> {
  await preauthenticate(incoming)
  if (incoming.transactionID) bad('El comando de plantillas gestiona su propia transacción')
  const command = object(input)
  if (JSON.stringify(command).length > 200000) bad('El comando supera el tamaño permitido', 413)
  const action = command.action as Action
  if (!actions.includes(action)) bad('Acción de plantilla desconocida')
  if (Object.keys(command).some(key => key !== 'action' && !keys[action].includes(key))) bad('Campo de comando desconocido')
  const payload = incoming.payload
  const req = await createLocalReq({ user: incoming.user ?? undefined }, payload)
  const transactionID = await payload.db.beginTransaction({ isolationLevel: 'read committed' })
  if (transactionID == null) bad('Transacciones requeridas', 503)
  req.transactionID = transactionID
  let published: number | null = null
  try {
    const actor = await requireTemplateAuthority(req, authority[action])
    const db = payload.db.sessions![transactionID].db as unknown as DB
    const context: Context = { req, db, actor }
    let result: TemplateResult
    if (action === 'create') result = await create(context, object(command.content))
    else if (action === 'derive') result = await derive(context, command)
    else {
      const template = integer(command.id, 'Plantilla')
      const resource = (await db.execute<Resource>(sql`SELECT template_id, revision, state, author_id FROM template_resources WHERE template_id = ${template} FOR UPDATE`)).rows[0]
      if (!resource) bad('Plantilla no disponible', 404)
      const current = await revision(db, template, Number(resource.revision))
      // A promotion answers its retry from the effective state of its slot, so it
      // checks the expected revision only when it has to write (promote()).
      if (action !== 'promote' && integer(command.expectedRevision, 'Revisión esperada') !== Number(resource.revision)) stale()
      if (action === 'edit') result = await saveRevision(context, template, buildStructure(await knownSlots(db, template, current), object(command.content)), object(command.content), 'edit', 'edit')
      else if (action === 'restore') result = await restore(context, template, current, command.version)
      else if (action === 'promote') result = await promote(context, template, resource, current, command)
      else if (action === 'publish') { result = await publish(context, template, resource, current, command); published = template }
      else result = await transition(context, template, resource, current, action)
    }
    await payload.db.commitTransaction(transactionID)
    if (published !== null) invalidateTemplateCache(published)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  } finally {
    writes.delete(req)
  }
}

type Context = { req: PayloadRequest; db: DB; actor: number }
const stale = (): never => bad('La plantilla cambió desde que la abrió. Recargue la revisión vigente.', 409)

async function revision(db: DB, template: number, number: number): Promise<Revision> {
  const row = (await db.execute<Revision>(sql`SELECT revision, structure, structure_hash, title, description, author_id, origin
    FROM template_revisions WHERE template_id = ${template} AND revision = ${number}`)).rows[0]
  if (!row || !isTemplateStructure(row.structure)) bad('Revisión de plantilla no disponible', 503)
  return { ...row, revision: Number(row.revision) }
}

/** Every slot this template ever knew, in any revision (publications and
 * promotions are revisions too). An identifier can only come back with the same
 * type and provenance; a page instance is the source of one identity only. */
async function knownSlots(db: DB, template: number, current: Revision | null) {
  const known = new Map<string, TemplateSlot>()
  const { rows } = await db.execute<{ structure: unknown }>(sql`SELECT structure FROM template_revisions WHERE template_id = ${template} ORDER BY revision`)
  for (const row of rows) if (isTemplateStructure(row.structure)) for (const slot of row.structure.slots) known.set(slot.slotId, slot)
  for (const slot of current?.structure.slots ?? []) known.set(slot.slotId, slot)
  return known
}

/** Slots of `structure` promoted from a page and not yet in any publication of
 * the template, with who prepared each promotion (TER-47 review requirement). */
export async function pendingPromotions(db: DB, template: number, structure: TemplateStructure) {
  if (!structure.slots.length) return []
  const { rows } = await db.execute<{ slot_id: string; prepared_by: number }>(sql`SELECT p.slot_id, p.prepared_by FROM template_promotions p
    WHERE p.template_id = ${template} AND p.slot_id IN (${sql.join(structure.slots.map(slot => sql`${slot.slotId}`), sql`,`)})
    AND NOT EXISTS (SELECT 1 FROM template_publications q CROSS JOIN LATERAL jsonb_array_elements(q.structure->'slots') s(slot)
      WHERE q.template_id = p.template_id AND s.slot->>'slotId' = p.slot_id) ORDER BY p.slot_id`)
  return rows.map(row => ({ slotId: row.slot_id, preparedBy: Number(row.prepared_by) }))
}

/** Builds the stored structure from editor input. New slots get a fresh UUID;
 * existing identifiers keep their type, schema version and provenance. */
export function buildStructure(known: Map<string, TemplateSlot>, content: Record<string, unknown>): TemplateStructure {
  if (Object.keys(content).some(key => !['title', 'description', 'mode', 'slots'].includes(key))) bad('Campo de plantilla desconocido')
  const mode = content.mode
  if (!(templateModes as readonly unknown[]).includes(mode)) bad('Modalidad de plantilla no válida')
  if (!Array.isArray(content.slots) || content.slots.length > templateLimits.slots) bad(`La plantilla admite como máximo ${templateLimits.slots} componentes`)
  const seen = new Set<string>()
  const slots = (content.slots as SlotInput[]).map((input, index) => {
    const row = object(input)
    if (Object.keys(row).some(key => !['slotId', 'type', 'label'].includes(key))) bad(`Componente ${index + 1}: campo desconocido`)
    const label = cleanText(row.label, templateLimits.label, `Nombre del componente ${index + 1}`)!
    if (row.slotId == null || row.slotId === '') {
      if (!isSlotType(row.type)) bad(`Componente ${index + 1}: tipo de componente no admitido`)
      const slotId = randomUUID()
      seen.add(slotId)
      return { slotId, type: row.type, schemaVersion: slotSchemaVersion(row.type), label }
    }
    if (!isStableId(row.slotId)) bad(`Componente ${index + 1}: identificador no válido`)
    const previous = known.get(row.slotId as string)
    if (!previous) bad(`Componente ${index + 1}: el identificador no pertenece a esta plantilla`)
    if (row.type !== undefined && row.type !== previous.type) bad(`El tipo de «${previous.label}» es inmutable (${slotTypeLabel(previous.type)}). Retire el componente y añada uno nuevo.`, 409)
    if (seen.has(previous.slotId)) bad(`Componente ${index + 1}: aparece dos veces`)
    seen.add(previous.slotId)
    return { ...previous, label }
  })
  const structure = normalizeStructure({ mode: mode as TemplateMode, slots })
  if (!isTemplateStructure(structure)) bad('Estructura de plantilla no válida')
  return structure
}

async function writeDraft(context: Context, template: number | null, title: string, description: string | null, structure: TemplateStructure) {
  const { req } = context
  const data = { title, description, mode: structure.mode, slots: structure.slots.map(slot => ({ slotId: slot.slotId, type: slot.type,
    schemaVersion: slot.schemaVersion, label: slot.label, sourcePage: slot.source?.page ?? null, sourceInstance: slot.source?.instance ?? null })) }
  writes.add(req)
  try {
    const doc = template === null
      ? await req.payload.create({ collection: 'templates', data, req, overrideAccess: false, depth: 0 })
      : await req.payload.update({ collection: 'templates', id: template, data, req, overrideAccess: false, depth: 0 })
    return Number(doc.id)
  } finally { writes.delete(req) }
}

async function event(context: Context, template: number, number: number, action: string, mode: 'approved' | 'direct' | null = null, detail: object | null = null) {
  const text = await jsonbText(context.db, detail)
  await attestTemplate(context.db, 'template_events', { template_id: template, revision: number, actor_id: context.actor, action, mode, detail: text })
  await context.db.execute(sql`INSERT INTO template_events (template_id, revision, actor_id, action, mode, detail)
    VALUES (${template}, ${number}, ${context.actor}, ${action}, ${mode}, ${text}::jsonb)`)
}

async function setResource(context: Context, template: number, number: number, state: State, author: number) {
  await context.db.execute(sql`INSERT INTO template_resources (template_id, revision, state, author_id) VALUES (${template}, ${number}, ${state}, ${author})
    ON CONFLICT (template_id) DO UPDATE SET revision = EXCLUDED.revision, state = EXCLUDED.state, author_id = EXCLUDED.author_id`)
}

/** Writes the working copy, an attested immutable revision, its event and the draft pointer. */
async function saveRevision(context: Context, template: number | null, structure: TemplateStructure, content: Record<string, unknown>, origin: string, action: string, detail: object | null = null): Promise<TemplateResult> {
  const title = cleanText(content.title, templateLimits.title, 'Título')!
  const description = cleanText(content.description, templateLimits.description, 'Descripción', false)
  const id = await writeDraft(context, template, title, description, structure)
  const { db } = context
  const number = Number((await db.execute<{ next: number }>(sql`SELECT coalesce(max(revision), 0) + 1 AS next FROM template_revisions WHERE template_id = ${id}`)).rows[0].next)
  const hash = await structureDigest(db, structure)
  await attestTemplate(db, 'template_revisions', { template_id: id, revision: number, author_id: context.actor, origin, structure_hash: hash, title, description })
  await db.execute(sql`INSERT INTO template_revisions (template_id, revision, structure, structure_hash, title, description, author_id, origin)
    VALUES (${id}, ${number}, ${JSON.stringify(structure)}::jsonb, ${hash}, ${title}, ${description}, ${context.actor}, ${origin})`)
  await event(context, id, number, action, null, detail)
  await setResource(context, id, number, 'draft', context.actor)
  return { id: String(id), revision: number, state: 'draft' }
}

async function create(context: Context, content: Record<string, unknown>) {
  return saveRevision(context, null, buildStructure(new Map(), content), content, 'create', 'create')
}

async function restore(context: Context, template: number, current: Revision, version: unknown) {
  const number = integer(version, 'Versión')
  const source = (await publications(context.db, template)).find(item => item.version === number)
  if (!source) bad('Versión publicada no disponible', 404)
  // Compatibility: identifiers keep their type; the catalog must still accept each version.
  const structure = buildStructure(await knownSlots(context.db, template, current), { mode: source.structure.mode,
    slots: source.structure.slots.map(slot => ({ slotId: slot.slotId, type: slot.type, label: slot.label })) })
  return saveRevision(context, template, structure, { title: current.title, description: current.description }, 'restore', 'restore', { version: number })
}

async function transition(context: Context, template: number, resource: Resource, current: Revision, action: 'submit' | 'approve' | 'reject' | 'return'): Promise<TemplateResult> {
  const state = resource.state
  let next: State
  if (action === 'submit') {
    if (!['draft', 'rejected'].includes(state)) bad('Solo un borrador o una revisión rechazada puede enviarse a revisión', 409)
    if (!current.structure.slots.length) bad('Añada al menos un componente antes de enviar la plantilla a revisión', 409)
    next = 'in-review'
  } else if (action === 'approve' || action === 'reject') {
    if (state !== 'in-review') bad('La revisión debe estar en revisión', 409)
    // Separation of duties: nobody reviews a revision they authored, nor approves
    // the publication of a promotion they prepared.
    if (Number(current.author_id) === context.actor) bad('El autor no puede revisar su propia revisión de plantilla', 403)
    if (action === 'approve' && (await pendingPromotions(context.db, template, current.structure)).some(item => item.preparedBy === context.actor)) {
      bad('Quien preparó la incorporación de un componente no puede aprobarla', 403)
    }
    next = action === 'approve' ? 'approved' : 'rejected'
  } else {
    if (!['in-review', 'approved', 'rejected'].includes(state)) bad('No hay revisión que devolver', 409)
    next = 'draft'
  }
  await event(context, template, current.revision, action)
  await setResource(context, template, current.revision, next, Number(resource.author_id))
  return { id: String(template), revision: current.revision, state: next }
}

async function publish(context: Context, template: number, resource: Resource, current: Revision, command: Record<string, unknown>): Promise<TemplateResult> {
  const { db } = context
  const direct = command.direct === true
  if (command.direct !== undefined && typeof command.direct !== 'boolean') bad('Indicador de publicación directa no válido')
  if (resource.state === 'published') bad('Esta revisión ya está publicada', 409)
  // TER-47: incorporating a promotion needs review and approval, never a direct publication.
  const pending = await pendingPromotions(db, template, current.structure)
  if (direct && pending.length) bad('La revisión incorpora componentes promovidos desde páginas: requiere revisión y aprobación independiente; no admite publicación directa', 409)
  let approver: number | null = null
  // Direct publication (no review) stays with the global administrator (system role).
  if (direct && !(await db.execute(sql`SELECT 1 WHERE illapa_is_administrator(${context.actor})`)).rows.length) {
    bad('La publicación directa de plantillas está reservada al administrador global', 403)
  }
  if (!direct) {
    if (resource.state !== 'approved') bad('Publique una revisión aprobada o use la publicación directa de administrador', 409)
    const decision = (await db.execute<{ action: string; actor_id: number }>(sql`SELECT action, actor_id FROM template_events
      WHERE template_id = ${template} AND revision = ${current.revision} AND action IN ('submit', 'approve', 'reject', 'return') ORDER BY id DESC LIMIT 1`)).rows[0]
    if (decision?.action !== 'approve') bad('Se requiere la aprobación vigente de esta revisión', 409)
    approver = Number(decision.actor_id)
    // The approval stands only while its author keeps global authority (revocation).
    const still = await db.execute(sql`SELECT 1 WHERE illapa_has_global_capability(${approver}, 'templates.review')`)
    if (!still.rows.length) bad('La autoridad de quien aprobó fue revocada; solicite una nueva revisión', 409)
    if (pending.some(item => item.preparedBy === approver)) bad('Quien preparó la incorporación de un componente no puede aprobar su publicación', 409)
  }
  // Every slot identifier of earlier publications keeps its type.
  const previous = await publications(db, template)
  for (const publication of previous) for (const slot of publication.structure.slots) {
    const next = current.structure.slots.find(item => item.slotId === slot.slotId)
    if (next && next.type !== slot.type) bad(`El componente «${slot.label}» cambió de tipo; no puede publicarse`, 409)
  }
  // Recomputed in this transaction, media locked: what was reviewed must still hold.
  const impact = await templateImpact(db, template, current.structure, current.structure_hash, impactMedia(context.req, db, true))
  if (impact.incompatible.length) {
    throw new APIError('Publicación bloqueada: hay páginas cuyo componente visible dejaría de mostrarse con la nueva estructura: ' +
      impact.incompatible.slice(0, 20).map(item => `${item.page.siteId} #${item.page.pageId} (${item.page.revision}): ${item.found} → ${item.expected}`).join('; '), 409)
  }
  // R2-1: a restored slot, a recovered anchor or fixed → flexible must not take a working page down.
  if (impact.policyConflicts.length) {
    throw new APIError('Publicación bloqueada por la política de componentes de páginas vinculadas: ' +
      impact.policyConflicts.slice(0, 20).map(item => `${item.page.siteId} #${item.page.pageId}: ${item.message}`).join('; '), 409)
  }
  if (impact.unavailableMedia.length) {
    throw new APIError('Publicación bloqueada: componentes que volverían a mostrarse usan medios retirados o no publicados; corrija esas páginas (otro medio u ocultar el componente) y vuelva a publicarlas: ' +
      impact.unavailableMedia.slice(0, 20).map(item => `${item.page.siteId} #${item.page.pageId} (medios ${item.media.join(', ')})`).join('; '), 409)
  }
  if (command.impactHash !== impact.hash) bad('El impacto de la publicación cambió o no se ha revisado. Consulte el impacto actual antes de publicar.', 409)
  const version = (previous.at(-1)?.version ?? 0) + 1
  const mode = direct ? 'direct' : 'approved'
  await event(context, template, current.revision, 'publish', mode, { version, impact: impact.hash, pages: impact.pages.length, sites: impact.sites.length })
  await attestTemplate(db, 'template_publications', { template_id: template, version, revision: current.revision, structure_hash: current.structure_hash,
    title: current.title, publisher_id: context.actor, approver_id: approver, mode, impact_hash: impact.hash })
  await db.execute(sql`INSERT INTO template_publications (template_id, version, revision, structure, structure_hash, title, publisher_id, approver_id, mode, impact_hash)
    SELECT template_id, ${version}, revision, structure, structure_hash, title, ${context.actor}, ${approver}, ${mode}, ${impact.hash}
    FROM template_revisions WHERE template_id = ${template} AND revision = ${current.revision}`)
  await setResource(context, template, current.revision, 'published', Number(resource.author_id))
  return { id: String(template), revision: current.revision, state: 'published', version }
}

/** The working revision of a page of the given site, read with server authority
 * after the global check and verified against its attested evidence: the exact
 * native version the editorial resource points to, with its fingerprint. */
async function sourcePage(context: Context, siteId: unknown, pageId: unknown) {
  if (typeof siteId !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(siteId)) bad('Sitio no válido')
  const page = integer(pageId, 'Página')
  const owner = (await context.db.execute<{ site: number; version_id: string; content_hash: string; fingerprint_algorithm: string }>(sql`
    SELECT r.site_id AS site, r.version_id, v.content_hash, v.fingerprint_algorithm FROM editorial_resources r
    JOIN sites s ON s.id = r.site_id
    JOIN editorial_revisions v ON v.collection = r.collection AND v.document_id = r.document_id AND v.version_id = r.version_id AND v.site_id = r.site_id
    WHERE r.collection = 'pages' AND r.document_id = ${String(page)} AND s.site_id = ${siteId}`)).rows[0]
  if (!owner) bad('Página no disponible en ese sitio', 404)
  const fields = context.req.payload.collections.pages.config.custom?.illapaEditorial?.contentFields as readonly string[] | undefined
  const found = await context.req.payload.findVersions({ collection: 'pages', req: context.req, overrideAccess: true, depth: 0, limit: 1,
    where: { and: [{ parent: { equals: page } }, { id: { equals: owner.version_id } }] } })
  const doc = found.docs[0]?.version as unknown as Record<string, unknown> | undefined
  if (!fields || !doc || !verifiesFingerprint(doc, fields, Number(owner.site), owner)) bad('La revisión vigente de la página no supera la verificación de integridad', 409)
  return { page: String(page), site: Number(owner.site), version: owner.version_id, doc, sections: Array.isArray(doc.sections) ? doc.sections as Record<string, unknown>[] : [] }
}

const explicitSlot = (row: Record<string, unknown>) => typeof row.slot === 'string' && row.slot !== ''

/** Free page → global template: the structure (types and order) only, never the data. */
async function derive(context: Context, command: Record<string, unknown>): Promise<TemplateResult> {
  const source = await sourcePage(context, command.siteId, command.pageId)
  if (source.doc.template != null) bad('La página ya está vinculada a una plantilla; solo una página libre puede convertirse en plantilla', 409)
  const counts = new Map<string, number>()
  const slots = source.sections.filter(row => isSlotType(row.blockType)).map(row => {
    const type = row.blockType as TemplateSlot['type']
    counts.set(type, (counts.get(type) ?? 0) + 1)
    return { slotId: randomUUID(), type, schemaVersion: slotSchemaVersion(type), label: `${slotTypeLabel(type)} ${counts.get(type)}`,
      ...(isStableId(row.instanceId) && !explicitSlot(row) ? { source: { page: source.page, instance: row.instanceId } } : {}) }
  })
  if (!slots.length) bad('La página no tiene componentes del catálogo que puedan formar una plantilla', 409)
  const structure = normalizeStructure({ mode: command.mode === 'fixed' ? 'fixed' : 'flexible', slots })
  if (!isTemplateStructure(structure)) bad('Estructura de plantilla no válida')
  return saveRevision(context, null, structure, { title: command.title }, 'derive', 'derive', { siteId: command.siteId, pageId: source.page, pageVersion: source.version })
}

/** Inserts `slot` into `structure` at the requested position of the draft. */
function place(structure: TemplateStructure, slot: TemplateSlot, placement: unknown, anchor: unknown): TemplateStructure {
  if (!(placements as readonly unknown[]).includes(placement)) bad('Posición no válida')
  const slots = [...structure.slots]
  if (placement === 'start') slots.unshift(slot)
  else if (placement === 'end') slots.push(slot)
  else {
    const at = slots.findIndex(item => item.slotId === anchor)
    if (at < 0) bad('El componente de referencia no existe en la revisión vigente de la plantilla', 409)
    slots.splice(placement === 'before' ? at : at + 1, 0, slot)
  }
  const next = normalizeStructure({ mode: structure.mode, slots })
  if (!isTemplateStructure(next)) bad(`La plantilla admite como máximo ${templateLimits.slots} componentes`)
  return next
}

/** Local component → slot of a global template (TER-47). Prepares a draft
 * revision of the template; nothing is published and no page changes. Once a
 * publication contains the slot, the source page's own instance fills it (same
 * data, no copy) if the page is linked to that template; other pages inherit the
 * slot hidden and empty.
 *
 * One identity per page instance and template (A1, M4): if this instance is
 * already the source of a slot of the template (promoted or derived), the answer
 * follows that slot's effective state. Present in the working draft: the same
 * slot, `idempotent`. Absent (retired from the draft, before or after a
 * publication): the same identity comes back in a new draft revision, with a new
 * impact, `resumed`. An instance that already fills a slot of the template its
 * page is linked to (explicitly or by provenance) is not local and is refused. */
async function promote(context: Context, template: number, resource: Resource, current: Revision, command: Record<string, unknown>): Promise<TemplateResult> {
  if (!isStableId(command.instanceId)) bad('Componente local no válido')
  const instance = command.instanceId
  const source = await sourcePage(context, command.siteId, command.pageId)
  const row = source.sections.find(item => item.instanceId === instance)
  if (!row) bad('El componente no existe en la revisión vigente de la página', 404)
  if (explicitSlot(row)) bad('El componente ya pertenece a una plantilla; solo se promueven componentes locales', 409)
  if (!isSlotType(row.blockType)) bad('Este tipo de componente no puede formar parte de una plantilla', 409)
  const detail = { siteId: command.siteId, pageId: source.page, pageVersion: source.version, instanceId: instance }
  const known = [...(await knownSlots(context.db, template, current)).values()]
  const existing = known.find(slot => slot.source?.page === source.page && slot.source.instance === instance)
  if (existing) {
    if (existing.type !== row.blockType) bad('El componente cambió de tipo desde su incorporación; no puede reanudarse', 409)
    if (current.structure.slots.some(slot => slot.slotId === existing.slotId)) {
      return { id: String(template), revision: current.revision, state: resource.state, slotId: existing.slotId, idempotent: true }
    }
    if (integer(command.expectedRevision, 'Revisión esperada') !== current.revision) stale()
    const structure = place(current.structure, existing, command.placement, command.anchor)
    const result = await saveRevision(context, template, structure, { title: current.title, description: current.description }, 'promote', 'promote',
      { ...detail, slotId: existing.slotId, resumed: true })
    return { ...result, slotId: existing.slotId, resumed: true }
  }
  // Really local: not adopted by a slot of the template the page is linked to.
  const linked = typeof source.doc.template === 'number' || typeof source.doc.template === 'string' ? integer(source.doc.template, 'Plantilla vinculada') : null
  const latest = linked ? await latestPublication(context.db, linked) : null
  if (linked && latest && resolveComposition({ pageId: source.page, sections: source.sections, template: { id: String(linked), version: latest.version, structure: latest.structure } })
    .slots.some(slot => slot.index !== undefined && slot.instanceId === instance)) {
    bad('El componente ya ocupa un componente de la plantilla vinculada a la página; solo se promueven componentes locales', 409)
  }
  if (integer(command.expectedRevision, 'Revisión esperada') !== current.revision) stale()
  const slot: TemplateSlot = { slotId: randomUUID(), type: row.blockType, schemaVersion: slotSchemaVersion(row.blockType),
    label: cleanText(command.label ?? slotTypeLabel(row.blockType), templateLimits.label, 'Nombre del componente')!, source: { page: source.page, instance } }
  const structure = place(current.structure, slot, command.placement, command.anchor)
  const result = await saveRevision(context, template, structure, { title: current.title, description: current.description }, 'promote', 'promote', { ...detail, slotId: slot.slotId })
  await attestTemplate(context.db, 'template_promotions', { template_id: template, slot_id: slot.slotId, source_page: source.page, source_site: source.site,
    source_instance: instance, source_version: source.version, revision: result.revision, prepared_by: context.actor })
  await context.db.execute(sql`INSERT INTO template_promotions (template_id, slot_id, slot, source_page, source_site, source_instance, source_version, revision, prepared_by)
    VALUES (${template}, ${slot.slotId}, ${JSON.stringify(slot)}::jsonb, ${source.page}, ${source.site}, ${instance}, ${source.version}, ${result.revision}, ${context.actor})`)
  return { ...result, slotId: slot.slotId }
}

export { latestPublication }
