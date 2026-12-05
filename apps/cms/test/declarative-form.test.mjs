// TER-42: pure panel helpers, no database or browser.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  asValues, booleanDraft, dateDraft, definitionChoices, definitionProblems, describeAttribute, inputText, integerDraft,
  latestVersion, readAttributes, recordId, siteLabel, textDraft, valueError, valuesReport, versionLabel, withValue,
} from '../src/declarative/form.ts'
import { limits, parseAttributes, parseDefinitionKey, parseValues } from '../src/declarative/schema.ts'

const attributes = parseAttributes([
  { key: 'title', label: 'Title', type: 'text', required: true, maxLength: 10 },
  { key: 'notes', label: 'Notes', type: 'textarea', maxLength: 20 },
  { key: 'days', label: 'Days', type: 'integer', min: 1, max: 30 },
  { key: 'featured', label: 'Featured', type: 'boolean', required: true },
  { key: 'since', label: 'Since', type: 'date' },
  { key: 'level', label: 'Level', type: 'select', options: 'easy\nhard\ntrue' },
])
const complete = { title: 'Sample', notes: 'one\ntwo', days: 5, featured: false, since: '2024-02-29', level: 'hard' }
const serverAccepts = check => { try { check(); return true } catch { return false } }

test('TER-42 panel value checks agree with the server parser for every field type', () => {
  const candidates = [
    complete, { title: 'x', featured: true }, {}, { title: 'x' }, { featured: true },
    ...[{ title: '' }, { title: '   ' }, { title: 'x'.repeat(11) }, { title: 'a\nb' }, { title: 1 }, { title: null },
      { notes: '' }, { notes: 'x'.repeat(21) }, { notes: 'a\u0000' }, { days: '5' }, { days: 0 }, { days: 31 }, { days: 1.5 }, { days: null },
      { featured: 'true' }, { featured: 0 }, { since: '' }, { since: '2023-02-29' }, { since: '2024-2-1' },
      { level: 'medium' }, { level: true }, { level: '' }, { extra: 1 }].map(patch => ({ ...complete, ...patch })),
  ]
  for (const values of candidates) {
    assert.equal(valuesReport(attributes, values).valid, serverAccepts(() => parseValues(attributes, values)), JSON.stringify(values))
  }
})

test('TER-42 panel reports each rejected field and keeps undeclared values visible', () => {
  const report = valuesReport(attributes, { title: 'x'.repeat(11), days: 'abc', old: 'kept', level: 'medium' })
  assert.deepEqual([...report.errors.keys()], ['title', 'days', 'featured', 'level'])
  assert.deepEqual(report.unknown, ['old'])
  assert.equal(report.errors.get('featured'), 'Campo obligatorio.')
  assert.match(report.errors.get('days'), /entre 1 y 30/)
  assert.equal(valueError(attributes[1], {}), undefined)
  // Prototype members are never mistaken for stored values.
  const named = parseAttributes([{ key: 'valueof', label: 'V', type: 'text' }])
  assert.equal(valueError(named[0], {}), undefined)
})

test('TER-42 panel reports the aggregate size limit the server enforces', () => {
  const large = parseAttributes(Array.from({ length: 4 }, (_, index) => ({ key: 'f' + index, label: 'F', type: 'textarea', maxLength: 10000 })))
  const values = character => Object.fromEntries(large.map(item => [item.key, character.repeat(10000)]))
  assert.equal(valuesReport(large, values('a')).valid, true)
  const report = valuesReport(large, values('é'))
  assert.equal(report.valid, false)
  assert.match(report.total, /64 KiB/)
})

test('TER-42 control drafts omit blanks and never coerce or drop typed input', () => {
  assert.equal(textDraft(''), undefined)
  assert.equal(textDraft('  '), '  ')
  assert.deepEqual(['', '0', '-7', '30'].map(integerDraft), [undefined, 0, -7, 30])
  // Anything else survives exactly as typed, to be rejected visibly.
  for (const raw of ['-', '-0', '007', '1.5', '1e3', ' 5', '5 ', 'abc', '9007199254740993']) {
    assert.equal(integerDraft(raw), raw)
    assert.equal(inputText(integerDraft(raw)), raw)
  }
  assert.deepEqual(['', 'true', 'false', 'yes'].map(booleanDraft), [undefined, true, false, 'yes'])
  assert.equal(dateDraft('', false), undefined)
  assert.equal(dateDraft('2024-02-29', false), '2024-02-29')
  // A half typed date must not silently remove an optional value.
  assert.equal(dateDraft('', true), '')
  assert.equal(valueError(attributes[4], { since: dateDraft('', true) }) !== undefined, true)
  assert.deepEqual([undefined, 'a', 0, false, null].map(inputText), ['', 'a', '0', 'false', 'null'])
})

test('TER-42 value updates replace or remove only the requested key', () => {
  const values = { a: 1, b: 2 }
  assert.deepEqual(withValue(values, 'a', 3), { a: 3, b: 2 })
  assert.deepEqual(withValue(values, 'c', false), { a: 1, b: 2, c: false })
  assert.deepEqual(withValue(values, 'a', undefined), { b: 2 })
  assert.deepEqual(withValue(values, 'z', undefined), values)
  assert.deepEqual(values, { a: 1, b: 2 })
  for (const input of [undefined, null, 'x', [1], 4]) assert.deepEqual(asValues(input), {})
})

const catalog = {
  truncated: false,
  sites: [
    { id: 1, siteId: 'edit', name: 'Editable', status: 'active', roles: ['editor'], capabilities: ['pages.read', 'pages.create', 'pages.update'] },
    { id: 2, siteId: 'read', name: 'Reviewed', status: 'active', roles: ['reviewer', 'publisher'], capabilities: ['pages.read', 'pages.approve', 'pages.publish'] },
    { id: 3, siteId: 'old', name: 'Old', status: 'archived', roles: ['editor'], capabilities: ['pages.read', 'pages.create', 'pages.update'] },
    { id: 4, siteId: 'draft', name: 'Draft', status: 'draft', roles: ['editor', 'reviewer'], capabilities: ['pages.read', 'pages.create', 'pages.update', 'pages.approve'] },
  ],
  types: [1, 2, 3, 4].map(site => ({ id: site * 10, site, key: 'sample', version: 3, label: 'Sample' })),
}

test('TER-42 panel offers only the type versions the server can accept', () => {
  assert.deepEqual(definitionChoices(catalog).map(type => type.id), [10, 40])
  const pinned = { id: 9, site: 1, key: 'sample', version: 2, label: 'Sample' }
  assert.deepEqual(definitionChoices(catalog, pinned).map(type => type.id), [9, 10], 'pinned or latest of the same type and site')
  assert.deepEqual(definitionChoices(catalog, catalog.types[0]).map(type => type.id), [10], 'no downgrade and no other type')
  assert.deepEqual(definitionChoices(catalog, { ...pinned, key: 'other' }).map(type => type.id), [9])
  assert.equal(latestVersion(catalog, { site: 2, key: 'sample' }), 3)
  assert.equal(latestVersion(catalog, { site: 2, key: 'none' }), undefined)
})

test('TER-42 site and version labels are explicit', () => {
  assert.equal(siteLabel(catalog.sites[0]), 'Editable (edit) · activo')
  assert.equal(siteLabel(catalog.sites[2]), 'Old (old) · archivado, solo lectura')
  assert.equal(versionLabel(catalog.types[0], 3), 'Sample · sample · v3 (última)')
  assert.equal(versionLabel({ ...catalog.types[0], version: 2 }, 3), 'Sample · sample · v2 (superada; última v3)')
  assert.equal(versionLabel(catalog.types[0]), 'Sample · sample · v3')
  assert.deepEqual([5, '5', { id: 5 }, { id: '5' }].map(recordId), [5, 5, 5, 5])
  for (const value of [undefined, null, '', '05', '5a', 0, -1, 1.5, {}, []]) assert.equal(recordId(value), undefined)
  assert.equal(describeAttribute(attributes[0]), 'Texto de una línea · máximo 10 caracteres · obligatorio · privado')
  assert.equal(describeAttribute(attributes[5]), 'Selección única · 3 opciones · opcional · privado')
})

test('TER-42 panel definition checks agree with the server parsers', () => {
  const base = { site: 1, key: 'sample', version: 1, label: 'Sample', attributes: [{ key: 'title', label: 'Title', type: 'text' }] }
  assert.deepEqual(definitionProblems(base), [])
  const row = base.attributes[0]
  const rows = [
    row, { ...row, id: 'row', maxLength: null, min: null, max: null, options: '' }, { ...row, key: 'Bad' }, { ...row, key: 'site' }, { ...row, label: '' },
    { ...row, type: undefined }, { ...row, maxLength: 501 }, { ...row, min: 1 }, { ...row, options: 'a' },
    { ...row, type: 'integer', min: 2, max: 1 }, { ...row, type: 'integer', max: 1.5 }, { ...row, type: 'integer', min: -1, max: 1 },
    { ...row, type: 'select' }, { ...row, type: 'select', options: 'a\na' }, { ...row, type: 'select', options: 'a\nb' },
    { ...row, type: 'boolean', maxLength: 3 }, { ...row, hooks: 'x' },
  ]
  for (const attribute of rows) {
    const problems = definitionProblems({ ...base, attributes: [attribute] })
    assert.equal(problems.length === 0, serverAccepts(() => parseAttributes([attribute])), JSON.stringify(attribute))
    for (const problem of problems) assert.match(problem, /^Campo 1: /)
  }
  for (const key of ['', 'Bad', 'a_b', 'ok-1', 'a'.repeat(49)]) {
    assert.equal(definitionProblems({ ...base, key }).length === 0, serverAccepts(() => parseDefinitionKey(key)), key)
  }
  for (const patch of [{ site: undefined }, { version: undefined }, { version: 0 }, { version: 1.5 }, { version: limits.versions + 1 },
    { label: '' }, { label: 'two\nlines' }, { label: 'x'.repeat(81) }, { attributes: 0 }, { attributes: [] },
    { attributes: Array.from({ length: limits.attributes + 1 }, (_, index) => ({ ...row, key: 'f' + index })) }]) {
    assert.ok(definitionProblems({ ...base, ...patch }).length, JSON.stringify(patch))
  }
  assert.deepEqual(definitionProblems({ ...base, attributes: [row, row] }), ['Campo 2: la clave está repetida.'])
})

test('TER-42 a stored definition outside the contract yields no form', () => {
  assert.equal(readAttributes(attributes.map(attribute => ({ ...attribute, id: 'row' })))?.length, 6)
  for (const input of [undefined, [], 0, [{ key: 'x', label: 'X', type: 'json' }]]) assert.equal(readAttributes(input), null)
})

test('TER-42 panel sources render data as text and evaluate nothing', () => {
  for (const directory of ['../src/admin/declarative/', '../src/declarative/']) {
    const url = new URL(directory, import.meta.url)
    for (const name of readdirSync(url).filter(name => /\.tsx?$/.test(name))) {
      const source = readFileSync(new URL(name, url), 'utf8')
      assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|\beval\s*\(|\bFunction\s*\(|new\s+Function|\bimport\s*\(|srcDoc|javascript:/, name)
    }
  }
})
