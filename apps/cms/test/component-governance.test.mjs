import assert from 'node:assert/strict'
import test from 'node:test'
import { componentAllowed, componentProfile, externalImageHosts } from '../../../packages/contracts/components-v1.ts'
import { validateComponents } from '../src/editorial/components.ts'
import { fingerprint } from '../src/editorial/fingerprint.ts'
import { instanceSchemaVersion } from '../src/editorial/composition/resolve.ts'
import { isPublicComponentV2 } from '../../../packages/contracts/public-page-v2.ts'

const external = { blockType: 'governed-image', schemaVersion: 1, source: 'external', externalUrl: 'https://images.example.org/photo.jpg', alt: 'Montaña', license: 'CC BY 4.0', credit: 'Autora' }
test('E: exact external hosts and complete image rights are enforced without fetching', () => {
  assert.deepEqual(externalImageHosts('images.example.org\ncdn.example.org'), ['images.example.org', 'cdn.example.org'])
  for (const value of ['localhost', '*.example.org', 'https://example.org/', '127.0.0.1', 'example.org\nexample.org']) assert.throws(() => externalImageHosts(value))
  const context = { profile: 'generic', allowedImageHosts: ['images.example.org'] }
  assert.doesNotThrow(() => validateComponents([external], true, context))
  assert.throws(() => validateComponents([external], true, { ...context, allowedImageHosts: [] }))
  for (const field of ['alt', 'credit', 'license', 'externalUrl']) assert.throws(() => validateComponents([{ ...external, [field]: '' }], true, context))
  assert.throws(() => validateComponents([{ ...external, image: 1 }], true, context))
  assert.doesNotThrow(() => validateComponents([{ ...external, hidden: true, license: '' }], true, { ...context, allowedImageHosts: [] }))
})
test('E: profile rules apply only to effective composition and preserve old approved snapshots', () => {
  assert.equal(componentAllowed('hero', 'generic'), false)
  assert.equal(componentAllowed('hero', 'home'), true)
  assert.equal(componentAllowed('itinerary', 'article'), false)
  assert.equal(componentProfile({ pageKind: 'tour' }), 'tour')
  assert.equal(componentProfile({ pageKind: 'commercial-hub', pathname: '/old/' }), 'legacy-v1')
  assert.equal(componentProfile({ pageKind: 'institutional', pathname: '/new/', slug: 'new' }), 'institutional')
  for (const pageKind of ['destination', 'article', 'declarative', 'institutional']) {
    const profile = componentProfile({ pageKind, slug: 'unified', profile: 'tour' })
    assert.equal(profile, pageKind, 'only the persisted pageKind determines the profile')
    assert.throws(() => validateComponents([{ blockType: 'itinerary', schemaVersion: 1, stages: [] }], false, { profile }))
  }
  const row = { blockType: 'hero', image: 1, schemaVersion: 1 }
  assert.throws(() => validateComponents([row], false, { profile: 'generic' }))
  assert.doesNotThrow(() => validateComponents([row], false, { profile: 'generic', effective: new Set() }))
  assert.doesNotThrow(() => validateComponents([{ ...row, schemaVersion: null }], false, { profile: 'generic', historical: true }))
})
test('E: metadata materialized by the additive migration keeps historical hashes and version 1 semantics', () => {
  const old = { sections: [{ blockType: 'governed-image', image: 1, heading: 'Antes' }] }
  const materialized = { sections: [{ ...old.sections[0], source: null, externalUrl: null, alt: null, credit: null, license: null, schemaVersion: null }] }
  assert.equal(fingerprint(old, ['sections'], 1), fingerprint(materialized, ['sections'], 1))
  assert.equal(instanceSchemaVersion(old.sections[0]), 1)
  assert.throws(() => validateComponents([{ ...old.sections[0], schemaVersion: 2 }], false))
  assert.ok(isPublicComponentV2({ type: 'image', image: { source: 'external', url: external.externalUrl, alt: external.alt, license: external.license, credit: external.credit }, instance: { id: 'one', origin: 'local', schemaVersion: 1 } }))
})
