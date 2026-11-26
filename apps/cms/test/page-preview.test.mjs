import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { projectPageSections } from '../src/editorial/pagePreviewProjection.ts'
import { isPagePreview } from '../src/editorial/pagePreviewContract.ts'

const textNode = (text, format = 0) => ({ type: 'text', version: 1, text, format, detail: 0, mode: 'normal', style: '' })
const paragraph = children => ({ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children })
const rich = children => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children } })
const target = (id = 1, pathname = '/tours/one/') => ({ collection: 'tours', id: String(id), title: `Tour ${id}`, pathname })
const ref = (id = 1) => ({ relationTo: 'tours', value: id })
const image = { title: 'Image', alt: 'Alternative', url: '/assets/00000000-0000-4000-8000-000000000000/card?preview=1' }
const resolvers = {
  link: async reference => reference.id === '99' ? null : target(reference.id, reference.id === '2' ? null : '/tours/one/'),
  media: async id => id === '1' ? { status: 'available', ...image }
    : id === '2' ? { status: 'withdrawn', url: null, title: 'Withdrawn', alt: 'Withdrawn' }
      : id === '3' ? { status: 'unavailable', url: null, title: 'Unavailable', alt: 'Unavailable' } : null,
}

test('TER-43 projects all six typed blocks in exact order with per-block link and media diagnostics', async () => {
  const xss = '<img src=x onerror=window.__ter43=1><script>window.__ter43=1</script>'
  const linked = { type: 'link', version: 3, direction: null, format: '', indent: 0,
    fields: { linkType: 'internal', newTab: false, doc: ref(2) }, children: [textNode('Draft destination')] }
  const sections = await projectPageSections([
    { blockType: 'prose', heading: xss, body: rich([paragraph([textNode(xss, 3), linked])]) },
    { blockType: 'selection', heading: 'Selection', items: [ref(1), ref(99)] },
    { blockType: 'governed-image', heading: 'Image', image: 1 },
    { blockType: 'hero', heading: 'Hero', text: 'Supporting', image: 2 },
    { blockType: 'cta', heading: 'CTA', label: 'Open', target: ref(2) },
    { blockType: 'gallery', heading: 'Gallery', items: [{ image: 1, caption: 'One' }, { image: 2 }, { image: 3 }, { image: 99 }] },
  ], resolvers)
  assert.deepEqual(sections.map(block => block.type), ['prose', 'selection', 'governed-image', 'hero', 'cta', 'gallery'])
  assert.deepEqual(sections.map(block => block.index), [0, 1, 2, 3, 4, 5])
  assert.equal(sections[0].heading, xss)
  assert.equal(sections[0].body[0].children[0].text, xss)
  assert.equal(sections[0].body[0].children[0].bold, true)
  assert.equal(sections[0].body[0].children[0].italic, true)
  assert.equal(sections[0].body[0].children[1].target.pathname, null)
  assert.equal(sections[0].diagnostics[0].code, 'link-unpublished')
  assert.equal(sections[1].items[0].target.pathname, '/tours/one/')
  assert.equal(sections[1].items[1].target, null)
  assert.equal(sections[1].diagnostics[0].code, 'link-unavailable')
  assert.deepEqual(sections[2].image, image)
  assert.equal(sections[3].image, null)
  assert.equal(sections[3].diagnostics[0].code, 'media-withdrawn')
  assert.equal(sections[4].diagnostics[0].code, 'link-unpublished')
  assert.deepEqual(sections[5].items.map(item => item.image), [image, null, null, null])
  assert.deepEqual(sections[5].diagnostics.map(item => item.code), ['media-withdrawn', 'media-unavailable', 'media-unavailable'])
  assert.ok(!JSON.stringify(sections[3]).includes('/assets/'), 'withdrawn media never receives a private URL')
})

test('TER-43 rejects malformed saved blocks and renders malformed Lexical as an inert diagnostic', async () => {
  await assert.rejects(() => projectPageSections([{ blockType: 'script', heading: 'Bad' }], resolvers), /Unknown saved page block/)
  await assert.rejects(() => projectPageSections({ length: 1 }, resolvers), /Invalid saved page sections/)
  const [block] = await projectPageSections([{ blockType: 'prose', heading: 'Unsafe legacy body', body: rich([
    { type: 'html', version: 1, html: '<script>window.__ter43=1</script>' },
  ]) }], resolvers)
  assert.deepEqual(block.body, [])
  assert.equal(block.diagnostics[0].code, 'invalid-content')
})

test('TER-43 client renderer contains no HTML execution sink and validates the response boundary', () => {
  for (const path of ['../src/admin/PagePreview.tsx', '../src/editorial/pagePreviewProjection.ts']) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /dangerouslySetInnerHTML|innerHTML|outerHTML|srcDoc|\beval\s*\(|new\s+Function|javascript:/)
  }
  const base = { siteId: 'site', id: '1', version: '2', state: 'draft', title: 'Safe', pageKind: 'library', sections: [] }
  assert.equal(isPagePreview(base), true)
  assert.equal(isPagePreview({ ...base, sections: [{ index: 0, type: 'script', heading: 'Bad', diagnostics: [] }] }), false)
  assert.equal(isPagePreview({ ...base, id: 1 }), false)
})
