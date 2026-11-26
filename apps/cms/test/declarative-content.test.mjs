// TER-42: pure contract tests, no database.
import assert from 'node:assert/strict'
import test from 'node:test'
import { attributeTypes, limits, parseAttributes, parseDefinitionKey, parseValues } from '../src/declarative/schema.ts'

const field = (type, extra = {}) => ({ key: 'sample', label: 'Sample', type, ...extra })
const all = parseAttributes([
  field('text', { key: 'title', required: true, maxLength: 10 }),
  field('textarea', { key: 'notes' }),
  field('integer', { key: 'days', min: 1, max: 30 }),
  field('boolean', { key: 'featured' }),
  field('date', { key: 'since' }),
  field('select', { key: 'level', options: 'easy\r\nhard' }),
])

test('TER-42 the field type set is small, closed and normalized', () => {
  assert.deepEqual(attributeTypes, ['text', 'textarea', 'integer', 'boolean', 'date', 'select'])
  assert.deepEqual(all.map(item => item.maxLength), [10, 2000, null, null, null, null])
  assert.equal(all[5].options, 'easy\nhard')
  // The admin panel sends empty values for hidden constraint inputs.
  assert.equal(parseAttributes([field('boolean', { id: 'row', required: null, maxLength: null, min: null, max: null, options: '' })])[0].required, false)
  for (const type of ['json', 'code', 'richText', 'relationship', 'upload', 'number', 'point', 'array', 'blocks', 'group', 'email', 'TEXT', '', null]) {
    assert.throws(() => parseAttributes([field(type)]), /unsupported field type/)
  }
})

test('TER-42 definitions cannot carry code, queries, patterns or unknown properties', () => {
  for (const name of ['hooks', 'validate', 'access', 'sql', 'pattern', 'regex', 'defaultValue', 'admin', 'custom', 'dbName', 'relationTo', 'localized', 'unique', 'index']) {
    assert.throws(() => parseAttributes([{ ...field('text'), [name]: 'DROP TABLE users' }]), /unknown property/)
  }
  assert.throws(() => parseAttributes([JSON.parse('{"key":"sample","label":"S","type":"text","__proto__":{"required":true}}')]), /unknown property/)
  for (const key of ['', 'Upper', '1x', 'with-dash', 'with space', 'x;drop', '__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty', 'id', 'site', 'values', 'revision', 'a'.repeat(49), 7]) {
    assert.throws(() => parseAttributes([field('text', { key })]), /key/)
  }
  assert.throws(() => parseAttributes([field('text'), field('integer')]), /duplicate field key/)
  for (const key of ['', 'A', 'a_b', '-a', 'a-', 'a--b', "a'; --", 'a'.repeat(49), null]) assert.throws(() => parseDefinitionKey(key))
  assert.equal(parseDefinitionKey('trail-guide-2'), 'trail-guide-2')
})

test('TER-42 definition constraints are bounded and type specific', () => {
  assert.throws(() => parseAttributes([]))
  assert.throws(() => parseAttributes({ 0: field('text'), length: 1 }))
  assert.throws(() => parseAttributes(Array.from({ length: limits.attributes + 1 }, (_, index) => field('text', { key: 'f' + index }))))
  for (const bad of [
    field('text', { label: '' }), field('text', { label: 'two\nlines' }), field('text', { label: 'x'.repeat(81) }),
    field('text', { required: 'true' }), field('text', { maxLength: 0 }), field('text', { maxLength: 501 }),
    field('text', { maxLength: 1.5 }), field('text', { maxLength: '10' }), field('textarea', { maxLength: 10001 }),
    field('integer', { maxLength: 10 }), field('text', { min: 1 }), field('integer', { min: 2, max: 1 }),
    field('integer', { max: 2147483648 }), field('boolean', { options: 'a' }), field('select'),
    field('select', { options: 'a\na' }), field('select', { options: 'a\n' }), field('select', { options: ' a' }),
    field('select', { options: ['a'] }), field('select', { options: 'x'.repeat(81) }),
    field('select', { options: Array.from({ length: 51 }, (_, index) => 'o' + index).join('\n') }),
  ]) assert.throws(() => parseAttributes([bad]), undefined, JSON.stringify(bad))
})

test('TER-42 values are a strict complete replacement without coercion', () => {
  const valid = { title: 'Inca', notes: 'one\ntwo', days: 5, featured: false, since: '2024-02-29', level: 'hard' }
  assert.deepEqual(parseValues(all, valid), valid)
  assert.deepEqual(parseValues(all, { title: 'Only' }), { title: 'Only' })
  for (const patch of [
    { extra: 1 }, { title: undefined }, { title: null }, { title: '   ' }, { title: 'x'.repeat(11) }, { title: 'a\nb' },
    { title: 'a\u0000b' }, { title: 'a\ud800' }, { title: 5 }, { notes: null }, { notes: 'a\u0001' }, { days: '5' },
    { days: 5.5 }, { days: 0 }, { days: 31 }, { days: Number.NaN }, { featured: 'false' }, { featured: 0 },
    { since: '2023-02-29' }, { since: '2024-13-01' }, { since: '2024-2-9' }, { since: '2024-02-29T00:00:00Z' },
    { since: '0000-01-01' }, { level: 'medium' }, { level: 'easy\nhard' }, { level: ['easy'] },
  ]) assert.throws(() => parseValues(all, { ...valid, ...patch }), undefined, JSON.stringify(patch))
  for (const input of [undefined, null, [], 'x', 1, '{"title":"x"}', new Date(), new Map()]) assert.throws(() => parseValues(all, input))
  assert.throws(() => parseValues(all, JSON.parse('{"title":"x","__proto__":{"days":1}}')), /unknown property/)
  assert.throws(() => parseValues(all, { title: 'x', constructor: 'x' }), /unknown property/)
  assert.throws(() => parseValues(all, {}), /title: required/)
  // An astral character is a well formed surrogate pair.
  assert.equal(parseValues(all, { title: '\u{1F600}' }).title, '\u{1F600}')
})

test('TER-42 the aggregate value size is bounded in UTF-8 bytes', () => {
  const large = parseAttributes(Array.from({ length: 4 }, (_, index) => field('textarea', { key: 'f' + index, maxLength: 10000 })))
  const values = character => Object.fromEntries(large.map(item => [item.key, character.repeat(10000)]))
  assert.ok(parseValues(large, values('a')))
  assert.throws(() => parseValues(large, values('é')), /64 KiB/)
})
