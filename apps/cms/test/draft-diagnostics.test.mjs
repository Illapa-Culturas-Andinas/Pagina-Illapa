import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { APIError } from 'payload'
import { sectionFields } from '../src/collections/content/blocks.ts'
import { diagnosePageContent } from '../src/editorial/draftDiagnosticsProjection.ts'
import { isDraftDiagnostics } from '../src/editorial/draftDiagnosticsContract.ts'

const textNode = (text, format = 0) => ({ type: 'text', version: 1, text, format, detail: 0, mode: 'normal', style: '' })
const paragraph = children => ({ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children })
const rich = children => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children } })
const ref = (id = 1) => ({ relationTo: 'tours', value: id })
const fields = sectionFields('pages')

function resolvers(calls = []) {
  return {
    authorize: async reference => {
      calls.push(reference)
      if (reference.collection === 'media' && reference.id !== '1') throw new APIError('Medio no disponible para este sitio o uso', 409)
      if (reference.id === '99') throw new APIError('Referencia no disponible en este sitio', 400)
      if (reference.id === '2') throw new APIError(`Publique primero el contenido relacionado: ${reference.collection} #${reference.id}`, 409)
    },
    withdrawn: async reference => reference.id === '2',
    route: async () => ({ taken: false, published: null }),
  }
}

test('TER-43 diagnoses all six typed blocks in exact reference order without returning renderable content', async () => {
  const xss = '<img src=x onerror=window.__ter43=1><script>window.__ter43=1</script>'
  const linked = { type: 'link', version: 3, direction: null, format: '', indent: 0,
    fields: { linkType: 'internal', newTab: false, doc: ref(2) }, children: [textNode('Draft destination')] }
  const calls = []
  const diagnostics = await diagnosePageContent(fields, { sections: [
    { blockType: 'prose', heading: xss, body: rich([paragraph([textNode(xss, 3), linked])]) },
    { blockType: 'selection', heading: 'Selection', items: [ref(1), ref(99)] },
    { blockType: 'governed-image', heading: 'Image', image: 1 },
    { blockType: 'hero', heading: 'Hero', text: 'Supporting', image: 2 },
    { blockType: 'cta', heading: 'CTA', label: 'Open', target: ref(2) },
    { blockType: 'gallery', heading: 'Gallery', items: [{ image: 1, caption: 'One' }, { image: 2 }, { image: 3 }, { image: 99 }] },
  ] }, resolvers(calls))

  assert.deepEqual(calls.map(reference => `${reference.collection}:${reference.id}`), [
    'tours:2', 'tours:1', 'tours:99', 'media:1', 'media:2', 'tours:2',
    'media:1', 'media:2', 'media:3', 'media:99',
  ])
  assert.deepEqual(diagnostics.map(item => item.code), [
    'link-unpublished', 'link-unavailable', 'media-withdrawn', 'link-unpublished',
    'media-withdrawn', 'media-unavailable', 'media-unavailable',
  ])
  assert.deepEqual(diagnostics.map(item => item.path), [
    'sections.body.root.children.0.children.1', 'sections.items', 'sections.image',
    'sections.target', 'sections.items.image', 'sections.items.image', 'sections.items.image',
  ])
  assert.ok(diagnostics.every(item => item.severity === 'error'))
  assert.ok(diagnostics.every(item => Object.keys(item).sort().join(',') === 'code,message,path,severity'))
  const serialized = JSON.stringify(diagnostics)
  assert.ok(!serialized.includes(xss), 'editor HTML/text is never copied to the diagnostic DTO')
  assert.ok(!serialized.includes('/assets/'), 'media URLs are not part of diagnostics')
})

test('TER-43 reports malformed blocks, malformed Lexical and incomplete required fields as inert diagnostics', async () => {
  const unknown = await diagnosePageContent(fields, { sections: [{ blockType: 'script', heading: 'Bad' }] }, resolvers())
  assert.equal(unknown.length, 1)
  assert.equal(unknown[0].code, 'invalid-content')
  assert.equal(unknown[0].path, 'sections')

  const malformed = await diagnosePageContent(fields, { sections: [{ blockType: 'prose', heading: 'Unsafe legacy body', body: rich([
    { type: 'html', version: 1, html: '<script>window.__ter43=1</script>' },
  ]) }] }, resolvers())
  assert.equal(malformed.length, 1)
  assert.equal(malformed[0].code, 'invalid-content')
  assert.equal(malformed[0].path, 'sections.body')
  assert.ok(!JSON.stringify(malformed).includes('<script>'))

  const incomplete = await diagnosePageContent(fields, { sections: [{ blockType: 'prose', body: rich([paragraph([textNode('Valid text')])]) }] }, resolvers())
  assert.equal(incomplete.length, 1)
  assert.equal(incomplete[0].code, 'invalid-content')
  assert.equal(incomplete[0].path, 'sections.heading')
  assert.match(incomplete[0].message, /obligatorio/)
})

test('TER-43 reports the route rules publication would reject, without echoing editor content', async () => {
  // The endpoint passes every configured Pages content field, including the route ones.
  const named = name => ({ name, type: 'text' })
  const routable = [...fields, named('pageKind'), named('pathname'),
    { name: 'routeChange', type: 'group', fields: [named('reason'), named('decision'), named('note')] }]
  const run = async (content, state = { taken: false, published: null }, asked = []) => (await diagnosePageContent(routable, content, {
    ...resolvers(), route: async pathname => { asked.push(pathname); return state },
  })).filter(item => item.code.startsWith('route-'))
  const asked = []
  assert.deepEqual(await run({ pageKind: 'institutional', pathname: '/About_Us' }, undefined, asked), [])
  assert.deepEqual(asked, ['/about-us/'], 'ownership is checked for the canonical path')
  for (const content of [{ pageKind: 'institutional', pathname: '/' }, { pageKind: 'home', pathname: '/inicio/' },
    { pageKind: 'institutional', pathname: '/admin/secret-draft' }, { pageKind: 'institutional', pathname: 'https://hostile.example/x' }]) {
    const found = await run(content)
    assert.deepEqual(found.map(item => [item.code, item.path]), [['route-invalid', 'pathname']])
    assert.ok(!JSON.stringify(found).includes('secret-draft') && !JSON.stringify(found).includes('hostile.example'))
  }
  assert.deepEqual((await run({ pageKind: 'institutional', pathname: '/taken/' }, { taken: true, published: null }))
    .map(item => item.code), ['route-conflict'])
  const moved = { taken: false, published: '/before/' }
  const change = { reason: 'Reason', note: 'Impact', decision: 'replace' }
  for (const routeChange of [undefined, null, { ...change, reason: ' ' }, { ...change, note: '' }, { ...change, decision: 'other' }]) {
    assert.deepEqual((await run({ pageKind: 'institutional', pathname: '/after/', routeChange }, moved))
      .map(item => item.code), ['route-change-undocumented'])
  }
  assert.deepEqual(await run({ pageKind: 'institutional', pathname: '/after/', routeChange: change }, moved), [])
  assert.deepEqual(await run({ pageKind: 'institutional', pathname: '/before/' }, moved), [])
})

test('TER-43 client contains no HTML execution sink and validates a metadata-only response boundary', () => {
  for (const path of ['../src/admin/DraftDiagnostics.tsx', '../src/editorial/draftDiagnosticsProjection.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|outerHTML|srcDoc|\beval\s*\(|new\s+Function|javascript:/)
  }
  const base = { siteId: 'site', id: '1', collection: 'pages', version: '2', state: 'draft', diagnostics: [] }
  assert.equal(isDraftDiagnostics(base), true)
  assert.equal(isDraftDiagnostics({ ...base, diagnostics: [{ path: 'title', code: 'script', severity: 'error', message: 'Bad' }] }), false)
  assert.equal(isDraftDiagnostics({ ...base, id: 1 }), false)
  assert.equal(isDraftDiagnostics({ ...base, sections: [] }), false, 'a renderable block tree is outside the client contract')
})
