import assert from 'node:assert/strict'
import test from 'node:test'
import { contentFields, contentTypes, proseBlock, selectionBlock } from '../src/collections/content/fields.ts'

test('registered content types have distinct field contracts and reusable blocks', () => {
  assert.equal(new Set(contentTypes).size, 5)
  for (const type of contentTypes) {
    const fields = contentFields(type)
    assert.equal(fields[0].name, 'title')
    assert.equal(new Set(fields.map(field => field.name)).size, fields.length)
  }
  assert.deepEqual(contentFields('pages').find(field => field.name === 'sections').blocks.map(block => block.slug),
    [proseBlock().slug, selectionBlock().slug])
})
