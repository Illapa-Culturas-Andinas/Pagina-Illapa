import assert from 'node:assert/strict'
import test from 'node:test'
import { builtinProfiles, isProfileKey, isPageKind, pageKinds, v1PageKinds } from '../src/profiles/model.ts'
import { parseProfileData, ProfileDataError } from '../src/profiles/validate.ts'
import { declarativeProfile } from '../src/profiles/declarative.ts'
import { clientProfile } from '../src/profiles/client.ts'

const rich = text => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text, format: 0, detail: 0, mode: 'normal', style: '' }] }] } })
const linked = (relationTo, value) => ({ root: { type: 'root', version: 1, direction: null, format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: null, format: '', indent: 0, children: [
  { type: 'link', version: 3, direction: null, format: '', indent: 0, fields: { linkType: 'internal', newTab: false, doc: { relationTo, value } }, children: [{ type: 'text', version: 1, text: 'ver', format: 0, detail: 0, mode: 'normal', style: '' }] }] }] } })
const tour = builtinProfiles.tour
const rejects = (fn, path) => assert.throws(fn, error => error instanceof ProfileDataError && error.path === path, path)

const completeTour = {
  productIdentity: 'INCA-4D', durationDays: 4,
  itinerary: [{ id: 'row-1', stage: 1, title: 'Cusco', description: rich('Llegada') }, { stage: 2, title: 'Camino', description: linked('pages', 7) }],
  inclusions: [{ item: 'Guía' }], exclusions: [], difficulty: 'moderate',
  faq: [{ question: '¿Altitud?', answer: '4200 m' }],
  cta: { label: 'Reservar', commercialReference: 'CRM-1', verificationEvidence: 'Contrato 2026' },
}

test('the profile catalog distinguishes built-in, specialised and declarative profiles', () => {
  for (const id of ['generic', 'home', 'institutional', 'commercial-hub', 'library']) assert.equal(builtinProfiles[id].fields.length, 0, id)
  for (const id of ['tour', 'destination', 'experience', 'article']) assert.ok(builtinProfiles[id].fields.length > 0, id)
  assert.equal(builtinProfiles.home.route, 'home')
  assert.equal(builtinProfiles['category-landing'].route, 'category')
  assert.ok(pageKinds.includes('declarative') && isPageKind('tour') && !isPageKind('script'))
  assert.deepEqual([...v1PageKinds], ['home', 'institutional', 'commercial-hub', 'library'])
  for (const key of ['tour', 'generic', 'declarative:fichas-tecnicas']) assert.ok(isProfileKey(key), key)
  for (const key of ['tours', 'declarative:', 'declarative:Bad', 'x'.repeat(80), 42, null, 'declarative:a b']) assert.equal(isProfileKey(key), false, String(key))
})

test('a complete tour validates, normalizes and reports its references', () => {
  const { data, refs } = parseProfileData(tour, completeTour, true)
  assert.equal(data.itinerary[0].id, undefined, 'transient row identity is discarded')
  assert.equal(data.exclusions, undefined, 'empty optional list is omitted')
  assert.deepEqual(data.cta, completeTour.cta)
  assert.deepEqual(refs, [{ collection: 'pages', id: '7', path: 'profileData.itinerary.1.description.root.children.0.children.0' }])
})

test('drafts admit missing required values; submission does not', () => {
  assert.deepEqual(parseProfileData(tour, { durationDays: 3 }, false).data, { durationDays: 3 })
  assert.deepEqual(parseProfileData(tour, null, false), { data: null, refs: [] })
  rejects(() => parseProfileData(tour, { durationDays: 3 }, true), 'profileData.productIdentity')
  rejects(() => parseProfileData(tour, null, true), 'profileData.productIdentity')
  rejects(() => parseProfileData(tour, { ...completeTour, itinerary: [{ stage: 1, title: 'x' }] }, true), 'profileData.itinerary.0.description')
})

test('wrong types, ranges, options and unknown keys are rejected', () => {
  rejects(() => parseProfileData(tour, { ...completeTour, durationDays: 0 }, false), 'profileData.durationDays')
  rejects(() => parseProfileData(tour, { ...completeTour, durationDays: 2.5 }, false), 'profileData.durationDays')
  rejects(() => parseProfileData(tour, { ...completeTour, durationDays: '4' }, false), 'profileData.durationDays')
  rejects(() => parseProfileData(tour, { ...completeTour, difficulty: 'impossible' }, false), 'profileData.difficulty')
  rejects(() => parseProfileData(tour, { ...completeTour, script: '<script>' }, false), 'profileData')
  rejects(() => parseProfileData(tour, { ...completeTour, itinerary: [{ stage: 1, html: '<iframe>' }] }, false), 'profileData.itinerary.0')
  rejects(() => parseProfileData(tour, { ...completeTour, itinerary: Array.from({ length: 101 }, () => ({})) }, false), 'profileData.itinerary')
  rejects(() => parseProfileData(tour, { ...completeTour, inclusions: [{ item: 'a\u0000b' }] }, false), 'profileData.inclusions.0.item')
  rejects(() => parseProfileData(tour, { ...completeTour, itinerary: [{ stage: 1, title: 't', description: '<p>html</p>' }] }, false), 'profileData.itinerary.0.description')
  rejects(() => parseProfileData(tour, [], false), 'profileData')
  rejects(() => parseProfileData(tour, Object.create({ polluted: true }), false), 'profileData')
  rejects(() => parseProfileData(builtinProfiles.generic, { anything: 1 }, false), 'profileData')
})

test('an optional group is all or nothing at submission', () => {
  rejects(() => parseProfileData(tour, { ...completeTour, cta: { label: 'Reservar' } }, true), 'profileData.cta.commercialReference')
  assert.deepEqual(parseProfileData(tour, { ...completeTour, cta: { label: 'Reservar' } }, false).data.cta, { label: 'Reservar' })
  const { cta, ...without } = completeTour
  assert.equal(parseProfileData(tour, { ...without, cta: { label: null, commercialReference: '', verificationEvidence: null } }, true).data.cta, undefined)
  assert.ok(cta)
})

test('article sources require public URLs and valid dates; destination parents are page references', () => {
  const article = builtinProfiles.article
  const base = { primaryTopic: 'Cusco', searchIntent: 'informativa', authorName: 'Redacción', editorialKind: 'guide' }
  const ok = parseProfileData(article, { ...base, sources: [{ label: 'INC', url: 'https://example.org/a', consultedAt: '2026-01-02T00:00:00.000Z' }], reviewedAt: '2026-02-01' }, true)
  assert.equal(ok.data.sources.length, 1)
  rejects(() => parseProfileData(article, { ...base, sources: [{ label: 'x', url: 'https://user:pw@example.org/', consultedAt: '2026-01-02' }] }, true), 'profileData.sources.0.url')
  rejects(() => parseProfileData(article, { ...base, sources: [{ label: 'x', url: 'javascript:alert(1)', consultedAt: '2026-01-02' }] }, true), 'profileData.sources.0.url')
  rejects(() => parseProfileData(article, { ...base, reviewedAt: '2026-02-30' }, true), 'profileData.reviewedAt')
  const destination = parseProfileData(builtinProfiles.destination, { geographicDescription: 'Andes', parent: '12' }, true)
  assert.deepEqual(destination.data, { geographicDescription: 'Andes', parent: 12 })
  assert.deepEqual(destination.refs, [{ collection: 'pages', id: '12', path: 'profileData.parent' }])
  rejects(() => parseProfileData(builtinProfiles.destination, { geographicDescription: 'Andes', parent: 0 }, true), 'profileData.parent')
})

test('a declarative profile uses the closed declarative catalogue and its stricter limits', () => {
  const profile = declarativeProfile({ id: 9, key: 'ficha-tecnica', version: 3, label: 'Ficha técnica' }, [
    { key: 'altitude', label: 'Altitud', type: 'integer', required: true, maxLength: null, min: 0, max: 9000, options: null, isPublic: true },
    { key: 'season', label: 'Temporada', type: 'select', required: false, maxLength: null, min: null, max: null, options: 'seca\nlluviosa', isPublic: false },
    { key: 'note', label: 'Nota', type: 'text', required: false, maxLength: 20, min: null, max: null, options: null, isPublic: false },
    { key: 'opened', label: 'Apertura', type: 'date', required: false, maxLength: null, min: null, max: null, options: null, isPublic: false },
  ])
  assert.equal(profile.key, 'declarative:ficha-tecnica')
  assert.equal(profile.pageKind, 'declarative')
  assert.equal(profile.definition, 9)
  assert.deepEqual(parseProfileData(profile, { altitude: 3400, season: 'seca' }, true).data, { altitude: 3400, season: 'seca' })
  rejects(() => parseProfileData(profile, { altitude: 9001 }, true), 'profileData.altitude')
  rejects(() => parseProfileData(profile, { altitude: 1, season: 'otoño' }, true), 'profileData.season')
  rejects(() => parseProfileData(profile, { altitude: 1, note: 'línea\nsalto' }, true), 'profileData.note')
  rejects(() => parseProfileData(profile, { altitude: 1, note: 'x'.repeat(21) }, true), 'profileData.note')
  rejects(() => parseProfileData(profile, { altitude: 1, opened: '2026-01-01T00:00:00Z' }, true), 'profileData.opened')
})

test('the panel schema mirrors the validated descriptors and carries no code', () => {
  const schema = clientProfile(tour)
  assert.equal(schema.key, 'tour')
  const byName = Object.fromEntries(schema.fields.map(field => [field.name, field]))
  assert.equal(byName.durationDays.type, 'number')
  assert.equal(byName.durationDays.step, 1)
  assert.equal(byName.itinerary.type, 'array')
  assert.equal(byName.itinerary.fields.find(field => field.name === 'description').type, 'richText')
  assert.equal(byName.cta.type, 'group')
  assert.equal(clientProfile(builtinProfiles.destination).fields.find(field => field.name === 'parent').relationTo, 'pages')
  assert.doesNotThrow(() => JSON.parse(JSON.stringify(schema)))
  assert.ok(!JSON.stringify(schema).includes('function'))
})
