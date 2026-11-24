import assert from 'node:assert/strict'
import test from 'node:test'
import { publicFixtures } from './public-fixtures.ts'

test('v1 has a closed synthetic fixture for every collection without public media', () => {
  assert.deepEqual(publicFixtures.map(item => item.collection), ['tours', 'destinations', 'experiences', 'articles', 'pages'])
  for (const item of publicFixtures) {
    assert.equal(item.schemaVersion, 1)
    assert.equal(item.seo.indexIntent, 'noindex')
    assert.ok(!JSON.stringify(item).includes('/assets'))
    assert.ok(!JSON.stringify(item).includes('mediaReferences'))
  }
})
