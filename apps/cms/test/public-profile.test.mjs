import assert from 'node:assert/strict'
import test from 'node:test'
import { preparePublicProfile, projectPublicProfile } from '../src/public/profile.ts'
import { isPublicProfileV2 } from '../../../packages/contracts/public-profile-v2.ts'

const context = { rich: value => value.root, resolve: id => id === 8 ? { collection: 'pages', pathname: '/destinos/cusco/', title: 'Cusco' } : null }
test('profile projection is explicit and omits commercial identity and verification evidence', async () => {
  const data = { pageKind: 'tour', profileVersion: 1, profileData: {
    productIdentity: 'PRIVATE-ID', durationDays: 4, difficulty: 'moderate',
    cta: { label: 'Reservar', commercialReference: 'PRIVATE-CRM', verificationEvidence: 'PRIVATE-EVIDENCE' },
    itinerary: [{ stage: 1, title: 'Cusco', description: { root: { type: 'root', version: 1, direction: null, format: '', indent: 0,
      children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '',
        children: [{ type: 'text', version: 1, text: 'Llegada', format: 0, detail: 0, mode: 'normal', style: '' }] }] } } }],
  } }
  await preparePublicProfile({ db: {} }, 1, data)
  const projected = projectPublicProfile(data, context)
  assert.equal(projected.data.durationDays, 4)
  assert.deepEqual(projected.data.cta, { label: 'Reservar' })
  assert.equal(JSON.stringify(projected).includes('PRIVATE'), false)
  assert.equal(isPublicProfileV2(projected), true)
  assert.equal(isPublicProfileV2({ ...projected, data: { ...projected.data, productIdentity: 'leak' } }), false)
  assert.equal(isPublicProfileV2({ ...projected, data: { cta: { label: 'x', verificationEvidence: 'leak' } } }), false)
})
test('a declarative profile exposes only its public fields at its pinned schema version', async () => {
  let query = 0
  let enabled = true
  const db = { execute: async () => ({ rows: ++query === 1 ? [{ id: 12, key: 'ficha', version: 3, label: 'Ficha' }] : query === 3 ? enabled ? [{ id: 12 }] : [] : [
    { key: 'public', label: 'Visible', type: 'text', required: true, maxLength: '40', min: null, max: null, options: null, isPublic: true },
    { key: 'private', label: 'Privado', type: 'text', required: false, maxLength: '40', min: null, max: null, options: null, isPublic: false },
  ] }) }
  const data = { pageKind: 'declarative', profileDefinition: 12, profileVersion: 3, profileData: { public: 'visible', private: 'secret' } }
  const ctx = { db, checkBudget: async () => {} }
  await preparePublicProfile(ctx, 1, data)
  assert.deepEqual(projectPublicProfile(data, context), { key: 'declarative:ficha', kind: 'declarative', version: 3, data: { public: 'visible' } })
  query = 0
  await assert.rejects(preparePublicProfile(ctx, 1, { ...data, profileVersion: 2 }), error => error.status === 503)
  query = 0; enabled = false
  await preparePublicProfile(ctx, 1, data)
  assert.equal(projectPublicProfile(data, context), undefined, 'disabled or absent exposure removes the whole declarative envelope')
})
