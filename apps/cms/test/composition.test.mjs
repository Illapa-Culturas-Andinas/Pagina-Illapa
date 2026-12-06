import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { resolveComposition, instanceKey, blockingIssues } from '../src/editorial/composition/resolve.ts'
import { isTemplateStructure, normalizeStructure, canonicalJSON, slotSchemaVersion, isStableId } from '../src/editorial/composition/model.ts'
import { fingerprint, fingerprintAlgorithm } from '../src/editorial/fingerprint.ts'

// TER-46/47 · Pure composition: effective order, anchors, conflicts, visibility,
// duplicated types, retire/restore and promotion adoption.

const id = () => randomUUID()
const [faqA, faqB, intro, itinerary, table] = [id(), id(), id(), id(), id()]
const slot = (slotId, type, label) => ({ slotId, type, schemaVersion: slotSchemaVersion(type), label })
const structure = (mode, slots) => ({ mode, slots })
const template = (mode, slots, version = 1) => ({ id: '7', version, structure: structure(mode, slots) })
const row = (blockType, extra = {}) => ({ blockType, instanceId: id(), ...extra })
const order = resolution => resolution.entries.map(entry => entry.row.label ?? entry.row.blockType)

test('free page: own instances in stored order, hidden ones left out, slot data inactive', () => {
  const rows = [row('heading', { label: 'h' }), row('faq', { label: 'f', hidden: true }), row('list', { label: 'l' }), row('faq', { label: 'old', slot: faqA })]
  const result = resolveComposition({ pageId: '1', sections: rows, template: null })
  assert.deepEqual(order(result), ['h', 'l'])
  assert.ok(result.entries.every(entry => entry.origin === 'local' && entry.slotId === undefined))
  assert.deepEqual(result.issues.map(item => item.kind), ['unbound-slot'])
})

test('linked page: template order decides, data is keyed by slotId not by position', () => {
  const slots = [slot(intro, 'rich-text', 'Intro'), slot(faqA, 'faq', 'FAQ principal'), slot(itinerary, 'itinerary', 'Itinerario')]
  // Stored in a different order than the template: position never matters.
  const rows = [row('itinerary', { slot: itinerary, label: 'it' }), row('faq', { slot: faqA, label: 'faq' }), row('rich-text', { slot: intro, label: 'intro' })]
  const result = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', slots) })
  assert.deepEqual(order(result), ['intro', 'faq', 'it'])
  assert.deepEqual(result.entries.map(entry => entry.slotId), [intro, faqA, itinerary])
  assert.ok(result.entries.every(entry => entry.origin === 'template'))
  // Reordering the template reorders every page without touching its data.
  const reordered = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', [slots[2], slots[0], slots[1]], 2) })
  assert.deepEqual(order(reordered), ['it', 'intro', 'faq'])
  assert.deepEqual(rows.map(item => item.label), ['it', 'faq', 'intro'], 'resolution never mutates the revision')
})

test('two slots of the same type are told apart by their identity', () => {
  const slots = [slot(faqA, 'faq', 'FAQ general'), slot(faqB, 'faq', 'FAQ de reservas')]
  const rows = [row('faq', { slot: faqB, label: 'reservas' }), row('faq', { slot: faqA, label: 'general' })]
  const result = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', slots) })
  assert.deepEqual(order(result), ['general', 'reservas'])
})

test('a slot without data on this page, or hidden, is not shown; its data is kept', () => {
  const slots = [slot(faqA, 'faq', 'FAQ'), slot(table, 'table', 'Tabla nueva')]
  const hidden = row('faq', { slot: faqA, hidden: true, label: 'faq' })
  const result = resolveComposition({ pageId: '1', sections: [hidden], template: template('fixed', slots) })
  assert.deepEqual(result.entries, [])
  assert.deepEqual(result.slots.map(item => item.state), ['hidden', 'empty'])
  assert.equal(result.slots[0].instanceId, hidden.instanceId)
})

test('retiring a slot hides its data; restoring the same identity shows it again', () => {
  const full = [slot(intro, 'rich-text', 'Intro'), slot(faqA, 'faq', 'FAQ')]
  const rows = [row('rich-text', { slot: intro, label: 'intro' }), row('faq', { slot: faqA, label: 'faq' })]
  const retired = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', [full[0]], 2) })
  assert.deepEqual(order(retired), ['intro'])
  assert.deepEqual(retired.issues.map(item => [item.kind, item.slotId]), [['retired-slot', faqA]])
  assert.ok(!blockingIssues.includes('retired-slot'))
  const restored = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', full, 3) })
  assert.deepEqual(order(restored), ['intro', 'faq'])
})

test('flexible template: deterministic combination of locals by anchor', () => {
  const slots = [slot(intro, 'rich-text', 'Intro'), slot(faqA, 'faq', 'FAQ')]
  const rows = [
    row('list', { placement: 'end', label: 'end-1' }),
    row('heading', { placement: 'after', anchor: intro, label: 'after-intro-1' }),
    row('faq', { slot: faqA, label: 'faq' }),
    row('heading', { placement: 'before', anchor: faqA, label: 'before-faq' }),
    row('rich-text', { slot: intro, label: 'intro' }),
    row('table', { placement: 'start', label: 'start' }),
    row('heading', { placement: 'after', anchor: intro, label: 'after-intro-2' }),
    row('list', { label: 'no-placement' }),
  ]
  const result = resolveComposition({ pageId: '1', sections: rows, template: template('flexible', slots) })
  assert.deepEqual(order(result), ['start', 'intro', 'after-intro-1', 'after-intro-2', 'before-faq', 'faq', 'end-1', 'no-placement'])
  assert.deepEqual(result.entries.map(entry => entry.origin), ['local', 'template', 'local', 'local', 'local', 'template', 'local', 'local'])
  // Same input, same output.
  assert.deepEqual(resolveComposition({ pageId: '1', sections: rows, template: template('flexible', slots) }), result)
})

test('a local anchor that disappears becomes an explicit conflict, without losing content', () => {
  const slots = [slot(intro, 'rich-text', 'Intro')]
  const orphan = row('heading', { placement: 'after', anchor: faqA, label: 'orphan' })
  const rows = [row('rich-text', { slot: intro, label: 'intro' }), orphan]
  const result = resolveComposition({ pageId: '1', sections: rows, template: template('flexible', slots) })
  assert.deepEqual(order(result), ['intro'])
  assert.deepEqual(result.issues.map(item => [item.kind, item.instanceId, item.slotId]), [['anchor-missing', orphan.instanceId, faqA]])
  assert.ok(blockingIssues.includes('anchor-missing'))
  assert.equal(rows[1].label, 'orphan', 'the instance stays in the revision')
})

test('fixed template: locals are inactive and reported; hidden locals do not block', () => {
  const slots = [slot(intro, 'rich-text', 'Intro')]
  const rows = [row('rich-text', { slot: intro, label: 'intro' }), row('list', { placement: 'end', label: 'local' }), row('list', { placement: 'end', hidden: true })]
  const result = resolveComposition({ pageId: '1', sections: rows, template: template('fixed', slots) })
  assert.deepEqual(order(result), ['intro'])
  assert.deepEqual(result.issues.map(item => [item.kind, item.hidden]), [['fixed-template', false], ['fixed-template', true]])
})

test('type mismatch and duplicated slot claims are conflicts', () => {
  const slots = [slot(faqA, 'faq', 'FAQ')]
  const result = resolveComposition({ pageId: '1', sections: [row('list', { slot: faqA })], template: template('fixed', slots) })
  assert.deepEqual(result.issues.map(item => item.kind), ['type-mismatch'])
  assert.equal(result.slots[0].state, 'mismatch')
  const duplicate = resolveComposition({ pageId: '1', sections: [row('faq', { slot: faqA, label: 'a' }), row('faq', { slot: faqA, label: 'b' })], template: template('fixed', slots) })
  assert.deepEqual(order(duplicate), ['a'])
  assert.deepEqual(duplicate.issues.map(item => item.kind), ['duplicate-slot'])
})

test('promotion: the source page adopts its own local instance (no copy); other pages get the slot hidden and empty', () => {
  const local = row('faq', { placement: 'after', anchor: intro, label: 'local faq' })
  const promoted = { ...slot(faqA, 'faq', 'FAQ promovida'), source: { page: '10', instance: local.instanceId } }
  const slots = [slot(intro, 'rich-text', 'Intro'), promoted]
  const source = resolveComposition({ pageId: '10', sections: [row('rich-text', { slot: intro, label: 'intro' }), local], template: template('flexible', slots, 2) })
  assert.deepEqual(order(source), ['intro', 'local faq'], 'shown once, at the new slot')
  assert.equal(source.entries[1].slotId, faqA)
  assert.equal(source.entries[1].instanceId, local.instanceId, 'same instance, same data')
  assert.equal(source.entries[1].origin, 'template')
  // Another page holding an instance with the same id cannot adopt it.
  const other = resolveComposition({ pageId: '11', sections: [row('rich-text', { slot: intro, label: 'other intro' }), { ...local, label: 'forged' }], template: template('flexible', slots, 2) })
  assert.deepEqual(order(other), ['other intro', 'forged'])
  assert.equal(other.slots[1].state, 'empty')
  // Activating it on another page with its own data.
  const activated = resolveComposition({ pageId: '11', sections: [row('faq', { slot: faqA, label: 'own data' })], template: template('flexible', slots, 2) })
  assert.deepEqual(order(activated), ['own data'])
})

test('instance keys are stable identities or the stored row identity', () => {
  const stable = id()
  assert.equal(instanceKey({ instanceId: stable }, 3), stable)
  assert.equal(instanceKey({ id: '6750d1e2a3b4c5d6e7f80910' }, 3), 'row-6750d1e2a3b4c5d6e7f80910')
  assert.equal(instanceKey({}, 3), 'index-3')
  assert.equal(isStableId(stable), true)
  assert.equal(isStableId(stable.toUpperCase()), false)
})

test('template structures: closed shape, stable unique ids, catalog types and versions', () => {
  const valid = structure('flexible', [slot(faqA, 'faq', 'FAQ'), slot(faqB, 'faq', 'FAQ 2')])
  assert.equal(isTemplateStructure(valid), true)
  assert.equal(isTemplateStructure({ ...valid, extra: 1 }), false)
  assert.equal(isTemplateStructure(structure('free', [])), false)
  assert.equal(isTemplateStructure(structure('fixed', [slot(faqA, 'faq', 'a'), slot(faqA, 'faq', 'b')])), false, 'duplicate slot id')
  assert.equal(isTemplateStructure(structure('fixed', [{ ...slot(faqA, 'faq', 'a'), slotId: '1' }])), false, 'position-like id')
  assert.equal(isTemplateStructure(structure('fixed', [slot(faqA, 'prose', 'a')])), false, 'legacy v1 block')
  assert.equal(isTemplateStructure(structure('fixed', [{ ...slot(faqA, 'faq', 'a'), schemaVersion: 99 }])), false, 'unknown schema version')
  assert.equal(isTemplateStructure(structure('fixed', [{ ...slot(faqA, 'faq', 'a'), source: { page: '1', instance: 'x' } }])), false)
  assert.equal(isTemplateStructure(structure('fixed', Array.from({ length: 61 }, () => slot(id(), 'faq', 'x')))), false)
  assert.equal(canonicalJSON({ b: 1, a: [{ d: 2, c: 1 }] }), '{"a":[{"c":1,"d":2}],"b":1}')
  assert.deepEqual(normalizeStructure({ mode: 'fixed', slots: [{ ...slot(faqA, 'faq', '  FAQ  ') }] }).slots[0].label, 'FAQ')
})

test('fingerprint v2 is the v1 digest for revisions without composition values', () => {
  assert.equal(fingerprintAlgorithm, 'illapa-content/2')
  const fields = ['title', 'template', 'sections']
  const legacy = { title: 'T', sections: [{ id: 'a', blockType: 'faq', blockName: null, items: [] }] }
  const migrated = { title: 'T', template: null, sections: [{ id: 'a', blockType: 'faq', blockName: null, items: [], instanceId: null, slot: null, placement: null, anchor: null, hidden: false }] }
  // Digest computed by the version 1 algorithm (fields title/sections only).
  const v1 = fingerprint(legacy, ['title', 'sections'], 1)
  assert.equal(fingerprint(migrated, fields, 1), v1)
  const composed = { ...migrated, sections: [{ ...migrated.sections[0], hidden: true }] }
  assert.notEqual(fingerprint(composed, fields, 1), v1, 'visibility is part of the approved revision')
  assert.notEqual(fingerprint({ ...migrated, template: 3 }, fields, 1), v1, 'the linked template is part of the approved revision')
  assert.notEqual(fingerprint({ ...migrated, sections: [{ ...migrated.sections[0], slot: faqA }] }, fields, 1), v1)
})
