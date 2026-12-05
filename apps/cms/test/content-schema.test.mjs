import assert from 'node:assert/strict'
import test from 'node:test'
import { contentFields, contentTypes, proseBlock, selectionBlock } from '../src/collections/content/fields.ts'

test('registered content types have distinct field contracts and reusable blocks', () => {
  assert.equal(new Set(contentTypes).size, 5)
  for (const type of contentTypes) {
    const fields = contentFields(type)
    assert.equal(fields[0].name, 'title')
    assert.equal(new Set(fields.map(field => field.name)).size, fields.length)
    assert.equal(fields.find(field => field.name === 'pathname').required, true)
    for (const target of contentTypes.filter(target => target !== type)) {
      const relation = fields.find(field => field.name === target)
      assert.equal(relation.type, 'relationship')
      assert.equal(relation.relationTo, target)
    }
  }
  // ADR-007 global catalog: v2 components plus every v1 block (kept for existing pages).
  const pageBlocks = contentFields('pages').find(field => field.name === 'sections').blocks.map(block => block.slug)
  assert.deepEqual(pageBlocks, ['heading', 'rich-text', 'faq', 'governed-image', 'video', 'gallery', 'list', 'links', 'itinerary', 'table', 'cta', 'selection', 'hero', 'prose'])
  for (const v1 of [proseBlock().slug, selectionBlock().slug, 'governed-image', 'hero', 'cta', 'gallery']) assert.ok(pageBlocks.includes(v1), v1)
})

test('only Pages offers sections and each model receives independent field objects', () => {
  for (const type of contentTypes) {
    const sections = contentFields(type).find(field => field.name === 'sections')
    assert.deepEqual(sections?.blocks.map(block => block.slug) ?? [], type === 'pages' ? ['heading', 'rich-text', 'faq', 'governed-image', 'video', 'gallery', 'list', 'links', 'itinerary', 'table', 'cta', 'selection', 'hero', 'prose'] : [])
  }
  const first = contentFields('pages')
  first.find(field => field.name === 'seo').fields.pop()
  first.find(field => field.name === 'sections').blocks.pop()
  assert.ok(contentFields('articles').find(field => field.name === 'seo').fields.some(field => field.name === 'reviewAt'))
  assert.equal(contentFields('pages').find(field => field.name === 'sections').blocks.length, 14)
})
