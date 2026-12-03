import assert from 'node:assert/strict'
import test from 'node:test'
import { validateContent } from '../src/editorial/content.ts'

const relationship = { name: 'items', type: 'relationship', relationTo: ['pages', 'tours'], hasMany: true, required: true }
const array = { name: 'rows', type: 'array', required: true, fields: [{ name: 'title', type: 'text', required: true }] }
const blocks = { name: 'sections', type: 'blocks', required: true, blocks: [{ slug: 'selection', fields: [relationship] }] }
const target = { relationTo: 'pages', value: 1 }

test('required multiple relations reject empty complete content but allow an incomplete draft', () => {
  assert.deepEqual(validateContent([relationship], { items: [] }, false), [])
  assert.throws(() => validateContent([relationship], { items: [] }, true), /items.*obligatorio/)
})
test('optional multiple relations may be empty in drafts and complete content', () => {
  for (const complete of [false, true]) assert.deepEqual(validateContent([{ ...relationship, required: false }], { items: [] }, complete), [])
})
test('required arrays and blocks must contain a row when complete', () => {
  for (const field of [array, blocks]) {
    assert.deepEqual(validateContent([field], { [field.name]: [] }, false), [])
    assert.throws(() => validateContent([field], { [field.name]: [] }, true), /obligatorio/)
  }
})
test('nested selection blocks recursively require their multiple relations', () => {
  const data = { sections: [{ blockType: 'selection', items: [] }] }
  assert.deepEqual(validateContent([blocks], data, false), [])
  assert.throws(() => validateContent([blocks], data, true), /sections.*items.*obligatorio/)
  const nested = { name: 'group', type: 'group', fields: [{ name: 'rows', type: 'array', fields: [blocks] }] }
  assert.throws(() => validateContent([nested], { group: { rows: [data] } }, true), /group.*rows.*sections.*items/)
})
test('null and undefined preserve incomplete drafts; mandatory values fail completion', () => {
  for (const field of [relationship, array, blocks]) for (const value of [null, undefined]) {
    assert.deepEqual(validateContent([field], { [field.name]: value }, false), [])
    assert.throws(() => validateContent([field], { [field.name]: value }, true), /obligatorio/)
    assert.deepEqual(validateContent([{ ...field, required: false }], { [field.name]: value }, true), [])
  }
})
test('present malformed composites and invalid IDs fail even in drafts', () => {
  for (const complete of [false, true]) {
    for (const field of [relationship, array, blocks]) for (const value of ['', '1', 1, {}, true]) {
      assert.throws(() => validateContent([field], { [field.name]: value }, complete))
    }
    for (const value of [0, -1, 1.5, '0', '-1', '1e2', {}, null, undefined]) {
      assert.throws(() => validateContent([relationship], { items: [{ relationTo: 'pages', value }] }, complete))
    }
    assert.throws(() => validateContent([blocks], { sections: [{ blockType: 'unknown', items: [target] }] }, complete))
    assert.throws(() => validateContent([array], { rows: [null] }, complete))
  }
})
test('valid multiple relations retain typed primitive identities and order', () => {
  const data = { sections: [{ blockType: 'selection', items: [target, { relationTo: 'tours', value: '2' }] }] }
  assert.deepEqual(validateContent([blocks], data, true), [
    { collection: 'pages', id: '1', path: 'sections.items' },
    { collection: 'tours', id: '2', path: 'sections.items' },
  ])
})

test('complete content stays within the public relation projection budget', () => {
  const fields = [relationship, { ...relationship, name: 'moreItems' }]
  const refs = Array.from({ length: 179 }, (_, index) => ({ relationTo: 'pages', value: index + 1 }))
  const within = { items: refs.slice(0, 100), moreItems: refs.slice(100, 178) }
  assert.equal(validateContent(fields, within, true).length, 178)
  const beyond = { ...within, moreItems: refs.slice(100) }
  assert.equal(validateContent(fields, beyond, false).length, 179)
  assert.throws(() => validateContent(fields, beyond, true), /máximo 178/)
})
