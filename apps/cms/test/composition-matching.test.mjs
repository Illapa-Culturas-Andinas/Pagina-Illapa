import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { resolveComposition, fitsSlot, effectiveIndexes } from '../src/editorial/composition/resolve.ts'
import { isTemplateStructure, slotSchemaVersion } from '../src/editorial/composition/model.ts'
import { pageUsage, templateImpact } from '../src/editorial/composition/store.ts'
import { assertInstanceIdentity } from '../src/editorial/components.ts'
import { validateContent } from '../src/editorial/content.ts'
import { fingerprint, verifiesFingerprint } from '../src/editorial/fingerprint.ts'
import { invalidateTemplateCache, snapshotStructures, templateCacheSize, templateKey } from '../src/public/template-structures.ts'

// TER-46/47 review round 1 · one matcher for read and impact (A1, A2),
// retained references (A3), snapshot-local template structures (M2), identity
// bound to its type (A2) and the per-revision fingerprint verifier.

const id = () => randomUUID()
const slot = (slotId, type, label, extra = {}) => ({ slotId, type, schemaVersion: slotSchemaVersion(type), label, ...extra })
const row = (blockType, extra = {}) => ({ blockType, instanceId: id(), ...extra })
const template = (mode, slots, version = 1) => ({ id: '7', version, structure: { mode, slots } })
const shown = resolution => resolution.entries.map(entry => entry.instanceId)

test('A1: a structure never repeats a provenance; the resolver shows one instance once even if it did', () => {
  const local = row('faq', { placement: 'end' })
  const source = { page: '10', instance: local.instanceId }
  const [a, b] = [id(), id()]
  const twice = { mode: 'flexible', slots: [slot(a, 'faq', 'FAQ derivada', { source }), slot(b, 'faq', 'FAQ promovida', { source })] }
  assert.equal(isTemplateStructure(twice), false, 'the model refuses the repeated provenance')
  assert.equal(isTemplateStructure({ ...twice, slots: [twice.slots[0], slot(b, 'faq', 'otra')] }), true)
  // Defense in depth: a corrupt structure that bypassed the validator.
  const result = resolveComposition({ pageId: '10', sections: [local], template: template('flexible', twice.slots) })
  assert.deepEqual(shown(result), [local.instanceId], 'one instance, one position')
  assert.deepEqual(result.slots.map(item => item.state), ['visible', 'empty'])
  assert.deepEqual(result.issues.map(item => [item.kind, item.slotId]), [['duplicate-source', b]])
  assert.equal(new Set(shown(result)).size, shown(result).length, 'no repeated instance key')
})

test('A2: one compatibility rule (type and schema version) for every filling', () => {
  const faq = slot(id(), 'faq', 'FAQ')
  assert.equal(fitsSlot(faq, { blockType: 'faq' }), true)
  assert.equal(fitsSlot(faq, { blockType: 'list' }), false)
  assert.equal(fitsSlot(faq, { blockType: 'faq', schemaVersion: 99 }), false, 'a version the catalog does not accept')
  assert.equal(fitsSlot({ ...faq, schemaVersion: 0 }, { blockType: 'faq' }), false)
  // Provenance adoption is checked like explicit occupation.
  const local = row('list', { placement: 'end' })
  const promoted = slot(id(), 'faq', 'FAQ', { source: { page: '10', instance: local.instanceId } })
  const result = resolveComposition({ pageId: '10', sections: [local], template: template('flexible', [promoted]) })
  assert.deepEqual(result.issues.map(item => item.kind), ['type-mismatch'])
  assert.deepEqual(shown(result), [], 'the read shows nothing for a mismatched adoption')
})

test('A2: explicit occupation wins over provenance; the source instance is reported, never shown twice', () => {
  const local = row('faq', { placement: 'end' })
  const promoted = slot(id(), 'faq', 'FAQ', { source: { page: '10', instance: local.instanceId } })
  const explicit = row('faq', { slot: promoted.slotId })
  const result = resolveComposition({ pageId: '10', sections: [local, explicit], template: template('flexible', [promoted]) })
  assert.deepEqual(shown(result), [explicit.instanceId])
  assert.deepEqual(result.issues.map(item => [item.kind, item.instanceId]), [['duplicate-slot', local.instanceId]])
})

/** Fake transaction for templateImpact: latest publication, then ledger rows. */
const impactDB = (current, links) => {
  const answers = [{ rows: current ? [{ version: 1, revision: 1, structure: current, structure_hash: 'a'.repeat(64), title: 'T', mode: 'direct', publisher_id: 1, approver_id: null, impact_hash: 'b'.repeat(64), published_at: '' }] : [] },
    { rows: links }]
  return { execute: async () => answers.shift() }
}
const link = (page, revision, sections) => ({ page_id: page, revision, usage: JSON.parse(JSON.stringify(pageUsage(sections))), site_key: 'illapa-es', site_name: 'ES', title: `P${page}` })

test('A2: the impact and the read resolve with the same matcher, so an incompatible promotion is blocked', async () => {
  const intro = slot(id(), 'rich-text', 'Intro')
  const local = row('list', { placement: 'end', items: [] })
  const current = { mode: 'flexible', slots: [intro] }
  // A candidate prepared from a draft whose instance kept the UUID with another type.
  const candidate = { mode: 'flexible', slots: [intro, slot(id(), 'faq', 'FAQ', { source: { page: '10', instance: local.instanceId } })] }
  const published = [row('rich-text', { slot: intro.slotId }), local]
  const impact = await templateImpact(impactDB(current, [link('10', 'published', published)]), 7, candidate, 'c'.repeat(64))
  const read = resolveComposition({ pageId: '10', sections: published, template: template('flexible', candidate.slots, 2) })
  assert.ok(read.issues.some(item => item.kind === 'type-mismatch'), 'the read would drop the visible component')
  assert.equal(impact.incompatible.length, 1, 'so the impact reports it and blocks the publication')
  assert.equal(impact.incompatible[0].instance, local.instanceId)
  assert.deepEqual(impact.adopted, [], 'never announced as adopted')
})

test('A2: two revisions (draft and published) holding the same identity are both evaluated', async () => {
  const intro = slot(id(), 'rich-text', 'Intro')
  const local = row('faq', { placement: 'end' })
  const candidate = { mode: 'flexible', slots: [intro, slot(id(), 'faq', 'FAQ', { source: { page: '10', instance: local.instanceId } })] }
  const draft = [row('rich-text', { slot: intro.slotId }), { ...local, hidden: true }]
  const published = [row('rich-text', { slot: intro.slotId }), local]
  const impact = await templateImpact(impactDB({ mode: 'flexible', slots: [intro] }, [link('10', 'draft', draft), link('10', 'published', published)]), 7, candidate, 'c'.repeat(64))
  assert.deepEqual(impact.adopted.map(item => [item.page.revision, item.instance]), [['draft', local.instanceId], ['published', local.instanceId]])
  assert.deepEqual(impact.incompatible, [])
  for (const sections of [draft, published]) {
    const read = resolveComposition({ pageId: '10', sections, template: template('flexible', candidate.slots, 2) })
    assert.equal(read.slots[1].instanceId, local.instanceId, 'the read adopts the same instance the impact announced')
  }
  // A conflict that already existed is not attributed to the new publication.
  const explicit = row('faq', { slot: candidate.slots[1].slotId })
  const again = await templateImpact(impactDB(candidate, [link('10', 'published', [...published, explicit])]), 7, candidate, 'c'.repeat(64))
  assert.deepEqual(again.incompatible, [])
})

test('A2: an instance identity keeps its type and never comes back after leaving the page', () => {
  const heading = row('heading')
  assert.doesNotThrow(() => assertInstanceIdentity([heading], [{ ...heading }, { blockType: 'faq' }]))
  assert.throws(() => assertInstanceIdentity([heading], [{ ...heading, blockType: 'list' }]), /conserva el tipo/)
  assert.throws(() => assertInstanceIdentity([], [{ blockType: 'heading', instanceId: heading.instanceId }]), /desconocido/)
  assert.throws(() => assertInstanceIdentity(undefined, [{ blockType: 'heading', instanceId: id() }]), /desconocido/, 'a new page receives identities from the server')
})

const image = { name: 'image', type: 'relationship', relationTo: 'media', custom: { illapaMediaKind: 'image' } }
const link1 = { name: 'page', type: 'relationship', relationTo: 'pages' }
const instanceFields = [{ name: 'instanceId', type: 'text' }, { name: 'slot', type: 'text' }, { name: 'hidden', type: 'checkbox' }]
const sectionsField = { name: 'sections', type: 'blocks', blocks: [
  { slug: 'governed-image', fields: [...instanceFields, { ...image, required: true }] },
  { slug: 'cta', fields: [...instanceFields, link1] },
] }

test('A3: references of components outside the effective composition are retained, not published', () => {
  const content = { sections: [{ blockType: 'governed-image', hidden: true, image: 5 }, { blockType: 'cta', page: 9 }, { blockType: 'governed-image', slot: id(), image: 6 }] }
  const hiddenOnly = validateContent([sectionsField], content, true)
  assert.deepEqual(hiddenOnly.map(ref => [ref.id, ref.section, ref.retained === true]), [['5', 0, true], ['9', 1, false], ['6', 2, false]])
  // With the effective composition of the read (here: only the CTA is shown).
  const effective = validateContent([sectionsField], content, true, new Set([1]))
  assert.deepEqual(effective.map(ref => [ref.id, ref.retained === true]), [['5', true], ['9', false], ['6', true]])
  // A hidden component keeps its data incomplete; the budget counts effective references only.
  assert.doesNotThrow(() => validateContent([sectionsField], { sections: [{ blockType: 'governed-image', hidden: true }] }, true))
  const many = { sections: Array.from({ length: 90 }, (_, at) => ({ blockType: 'cta', page: at + 1, hidden: at >= 2 })) }
  assert.doesNotThrow(() => validateContent([{ ...sectionsField }], many, true))
  const effectiveRows = new Set(Array.from({ length: 90 }, (_, at) => at))
  assert.equal(validateContent([sectionsField], { sections: many.sections.map(item => ({ ...item, hidden: false })) }, true, effectiveRows).filter(ref => !ref.retained).length, 90)
  // The free page resolution decides effectiveness: slot data of a free page is retained.
  const resolution = resolveComposition({ pageId: '1', sections: content.sections, template: null })
  assert.deepEqual([...effectiveIndexes(resolution)], [1])
})

test('M2: a structure evicted while another loads stays in the snapshot', async () => {
  const structure = (type) => ({ mode: 'fixed', slots: [slot(id(), type, type)] })
  const [a, b] = [structure('faq'), structure('list')]
  const hashA = 'a'.repeat(64), hashB = 'b'.repeat(64)
  const fail = () => { throw new Error('503') }
  // A first read loads template 1 into the shared map.
  await snapshotStructures(new Map([[1, { version: 3, hash: hashA }]]), new Map(), async () => [{ template_id: 1, version: 3, structure_hash: hashA, structure: a }], fail)
  assert.ok(templateCacheSize() >= 1)
  // A second read has template 1 as a hit and template 2 as a miss; while the
  // miss loads, a publication of template 1 in this process evicts it.
  const local = new Map()
  const result = await snapshotStructures(new Map([[1, { version: 3, hash: hashA }], [2, { version: 1, hash: hashB }]]), local, async misses => {
    assert.deepEqual(misses.map(([template]) => template), [2], 'only the miss is loaded')
    invalidateTemplateCache(1)
    return [{ template_id: 2, version: 1, structure_hash: hashB, structure: b }]
  }, fail)
  assert.deepEqual(result.get(1), a, 'the evicted hit is still served from the snapshot map')
  assert.deepEqual(result.get(2), b)
  assert.ok(local.has(templateKey(1, 3, hashA)))
  await assert.rejects(snapshotStructures(new Map([[3, { version: 1, hash: hashA }]]), new Map(), async () => [{ template_id: 3, version: 1, structure_hash: hashA, structure: { mode: 'x' } }], fail), /503/)
})

test('fingerprint: the verifier follows the algorithm persisted with the revision', () => {
  const fields = ['title', 'template', 'sections']
  const legacy = { title: 'T', template: null, sections: [{ id: 'a', blockType: 'faq', items: [], instanceId: null, slot: null, placement: null, anchor: null, hidden: false }] }
  const hash = fingerprint(legacy, fields, 1)
  assert.equal(verifiesFingerprint(legacy, fields, 1, { content_hash: hash, fingerprint_algorithm: 'illapa-content/1' }), true, 'old revisions verify unchanged')
  assert.equal(verifiesFingerprint(legacy, fields, 1, { content_hash: hash }), true, 'no stored algorithm reads as version 1')
  const composed = { ...legacy, sections: [{ ...legacy.sections[0], hidden: true }] }
  const composedHash = fingerprint(composed, fields, 1)
  assert.equal(verifiesFingerprint(composed, fields, 1, { content_hash: composedHash, fingerprint_algorithm: 'illapa-content/2' }), true)
  assert.equal(verifiesFingerprint(composed, fields, 1, { content_hash: composedHash, fingerprint_algorithm: 'illapa-content/1' }), false,
    'a version 1 revision never verifies with composition values written later')
  assert.equal(verifiesFingerprint(composed, fields, 1, { content_hash: composedHash, fingerprint_algorithm: 'illapa-content/9' }), false)
  assert.equal(verifiesFingerprint(legacy, fields, 1, undefined), false)
})
