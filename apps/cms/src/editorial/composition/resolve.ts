import { acceptsSlotVersion, isSlotType, isStableId, slotSchemaVersion, type TemplateSlot, type TemplateStructure } from './model.ts'

/** TER-46/47 · Effective composition of a page. Pure and deterministic: the
 * same template publication and page revision always give the same order.
 *
 * This is the ONLY matching of page instances to template slots. The public
 * read (public/v2.ts), the page workflow (store.ts checkPageTemplate), the
 * publication impact (store.ts templateImpact) and the admin editor all call
 * `resolveComposition`, so what the impact announces is what the read serves.
 *
 * Free page (no template): the page's own instances in their stored order.
 * Linked page: the slots of the template publication, in its order. A slot is
 * filled by
 *   1. the instance whose `slot` names it (explicit occupation), otherwise
 *   2. on its source page only, the local instance it was promoted or derived
 *      from (`source`, same data, never a copy). An explicit occupation wins:
 *      the source instance is then kept, reported and never shown twice.
 * One instance fills at most one slot. A filling instance must be of the slot's
 * type with a schema version the catalog accepts; otherwise the slot is a
 * `mismatch` and shows nothing. In a flexible template the page's local
 * instances are inserted by their anchor: all `start` locals, then per slot its
 * `before` locals, the slot itself and its `after` locals, then all `end`
 * locals; within one anchor the stored order of the page decides. A fixed
 * template shows no local instance.
 *
 * Hidden instances, slots without data on this page, data of a retired slot,
 * locals whose anchor disappeared and every other inconsistency are left out of
 * the result and reported as issues; the data itself stays in the revision. */

export type InstanceRow = Record<string, unknown>
export type LinkedTemplate = { id: string; version: number; structure: TemplateStructure }
export type Origin = 'template' | 'local'
/** How a slot got its instance: explicit `slot` value, or provenance adoption. */
export type Via = 'explicit' | 'source'
export type Entry = { row: InstanceRow; index: number; instanceId: string; origin: Origin; slotId?: string }
export type SlotState = 'visible' | 'hidden' | 'empty' | 'mismatch'
export type SlotView = { slotId: string; type: string; label: string; state: SlotState; instanceId?: string; index?: number; via?: Via; hidden?: boolean }
export type IssueKind = 'anchor-missing' | 'fixed-template' | 'retired-slot' | 'unbound-slot' | 'type-mismatch' | 'duplicate-slot' | 'duplicate-source'
export type Issue = { kind: IssueKind; index: number; instanceId: string; slotId?: string; hidden: boolean }
export type Resolution = { entries: Entry[]; slots: SlotView[]; issues: Issue[] }

/** Issues that must be resolved before a revision is sent to review or approved
 * (only when the instance would otherwise be visible). The others only inform:
 * retained data of a retired slot or of a former template, and a provenance
 * repeated by a corrupt structure (the instance is shown once, see A1). */
export const blockingIssues: readonly IssueKind[] = ['anchor-missing', 'fixed-template', 'type-mismatch', 'duplicate-slot']
/** Conflicts that make a template publication incompatible with a page
 * revision: a visible instance would disappear (store.ts templateImpact). */
export const incompatibleIssues: readonly IssueKind[] = ['type-mismatch', 'duplicate-slot']

const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : null

/** Stable identity of an instance; rows saved before TER-46 have none and fall
 * back to their stored row identity within that exact revision. */
export function instanceKey(row: InstanceRow, index: number): string {
  if (isStableId(row.instanceId)) return row.instanceId
  return typeof row.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(row.id) ? `row-${row.id}` : `index-${index}`
}

/** Schema version of an instance's data: the catalog version of its type when
 * it does not carry one (every saved instance is valid for the catalog). */
export function instanceSchemaVersion(row: InstanceRow): number {
  if (Number.isInteger(row.schemaVersion)) return row.schemaVersion as number
  return isSlotType(row.blockType) ? slotSchemaVersion(row.blockType) : 0
}

/** The one compatibility rule of a slot and the instance that fills it. */
export function fitsSlot(slot: Pick<TemplateSlot, 'type' | 'schemaVersion'>, row: InstanceRow): boolean {
  return row.blockType === slot.type && acceptsSlotVersion(slot.type, slot.schemaVersion) && acceptsSlotVersion(slot.type, instanceSchemaVersion(row))
}

export function resolveComposition(input: { pageId?: string | null; sections: unknown; template: LinkedTemplate | null }): Resolution {
  const rows = (Array.isArray(input.sections) ? input.sections : []).map((row, index) =>
    ({ row: (row && typeof row === 'object' && !Array.isArray(row) ? row : {}) as InstanceRow, index }))
  type At = (typeof rows)[number]
  const issues: Issue[] = []
  const issue = (kind: IssueKind, at: At, slotId?: string) =>
    issues.push({ kind, index: at.index, instanceId: instanceKey(at.row, at.index), ...(slotId ? { slotId } : {}), hidden: at.row.hidden === true })
  const entry = (at: At, origin: Origin, slotId?: string): Entry =>
    ({ row: at.row, index: at.index, instanceId: instanceKey(at.row, at.index), origin, ...(slotId ? { slotId } : {}) })

  if (!input.template) {
    const entries: Entry[] = []
    for (const at of rows) {
      if (text(at.row.slot)) { issue('unbound-slot', at, String(at.row.slot)); continue }
      if (at.row.hidden !== true) entries.push(entry(at, 'local'))
    }
    return { entries, slots: [], issues }
  }

  const { structure } = input.template
  const slotIds = new Set(structure.slots.map(slot => slot.slotId))
  const filled = new Map<string, { at: At; via: Via }>()
  const consumed = new Set<number>()
  // 1. Explicit occupation, in stored order.
  for (const at of rows) {
    const slot = text(at.row.slot)
    if (!slot) continue
    consumed.add(at.index)
    if (!slotIds.has(slot)) { issue('retired-slot', at, slot); continue }
    if (filled.has(slot)) { issue('duplicate-slot', at, slot); continue }
    filled.set(slot, { at, via: 'explicit' })
  }
  // 2. Provenance, on the source page only, each instance at most once.
  const locals = new Map<string, At>()
  for (const at of rows) if (!text(at.row.slot) && isStableId(at.row.instanceId) && !locals.has(at.row.instanceId)) locals.set(at.row.instanceId, at)
  const adopted = new Set<number>()
  for (const slot of structure.slots) {
    if (!slot.source || !input.pageId || slot.source.page !== input.pageId) continue
    const original = locals.get(slot.source.instance)
    if (!original) continue
    if (adopted.has(original.index)) { issue('duplicate-source', original, slot.slotId); continue }
    adopted.add(original.index); consumed.add(original.index)
    if (filled.has(slot.slotId)) issue('duplicate-slot', original, slot.slotId)
    else filled.set(slot.slotId, { at: original, via: 'source' })
  }

  const slots: SlotView[] = []
  const placed = new Map<string, Entry | null>()
  for (const slot of structure.slots) {
    const match = filled.get(slot.slotId)
    const base = { slotId: slot.slotId, type: slot.type, label: slot.label }
    if (!match) { slots.push({ ...base, state: 'empty' }); placed.set(slot.slotId, null); continue }
    const { at, via } = match
    const view = { ...base, instanceId: instanceKey(at.row, at.index), index: at.index, via, hidden: at.row.hidden === true }
    if (!fitsSlot(slot, at.row)) {
      issue('type-mismatch', at, slot.slotId); slots.push({ ...view, state: 'mismatch' }); placed.set(slot.slotId, null)
    } else if (at.row.hidden === true) {
      slots.push({ ...view, state: 'hidden' }); placed.set(slot.slotId, null)
    } else {
      slots.push({ ...view, state: 'visible' }); placed.set(slot.slotId, entry(at, 'template', slot.slotId))
    }
  }

  const start: Entry[] = [], end: Entry[] = []
  const before = new Map<string, Entry[]>(), after = new Map<string, Entry[]>()
  for (const at of rows) {
    if (consumed.has(at.index)) continue
    if (structure.mode === 'fixed') { issue('fixed-template', at); continue }
    const placement = at.row.placement, anchor = text(at.row.anchor)
    if (placement === 'before' || placement === 'after') {
      if (!anchor || !slotIds.has(anchor)) { issue('anchor-missing', at, anchor ?? undefined); continue }
      if (at.row.hidden === true) continue
      const group = placement === 'before' ? before : after
      group.set(anchor, [...group.get(anchor) ?? [], entry(at, 'local')])
    } else if (at.row.hidden !== true) {
      (placement === 'start' ? start : end).push(entry(at, 'local'))
    }
  }
  const entries: Entry[] = [...start]
  for (const slot of structure.slots) {
    entries.push(...before.get(slot.slotId) ?? [])
    const own = placed.get(slot.slotId)
    if (own) entries.push(own)
    entries.push(...after.get(slot.slotId) ?? [])
  }
  entries.push(...end)
  return { entries, slots, issues }
}

/** Native positions of the instances the public read would show. */
export const effectiveIndexes = (resolution: Resolution) => new Set(resolution.entries.map(entry => entry.index))
