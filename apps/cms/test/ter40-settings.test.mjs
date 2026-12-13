import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { settingsIssues, settingsWriteData } from '../src/collections/siteSettingsPolicy.ts'
import { fingerprint } from '../src/editorial/fingerprint.ts'
import { isPublicSettingsV2 } from '../../../packages/contracts/public-settings-v2.ts'

const fail = path => { throw Error(path) }

test('TER-40: navegación discriminada con un solo destino, agrupadores de primer nivel y URL segura', () => {
  const external = { label: 'Externo', linkKind: 'external', externalUrl: 'https://example.com/' }
  const category = { label: 'Categoría', linkKind: 'category', target: { relationTo: 'categories', value: 1 } }
  const group = { label: 'Grupo', linkKind: 'group', subItems: [category, external] }
  assert.doesNotThrow(() => settingsIssues({ mainNavigation: [group] }, true, fail))
  const { mainNavigation: [write] } = settingsWriteData({ mainNavigation: [group] })
  assert.equal(write.target, null)
  assert.equal(write.subItems[1].target, null)
  assert.deepEqual(write.subItems[0].target, category.target)
  for (const row of [
    { ...category, linkKind: 'page' }, { ...category, externalUrl: external.externalUrl },
    { ...external, externalUrl: 'https://169.254.169.254/' }, { ...external, externalUrl: 'https://user@example.com/' },
    { ...external, target: category.target }, { ...group, subItems: [group] },
  ]) assert.throws(() => settingsIssues({ mainNavigation: [row] }, true, fail))
  assert.throws(() => settingsIssues({ socialLinks: [{ network: 'x', externalUrl: external.externalUrl },
    { network: 'x', externalUrl: external.externalUrl }] }, true, fail), /repite/)
})

test('TER-40: un vínculo heredado puede mantenerse, pero no añadir ni duplicar su destino', () => {
  const tour = { label: 'Tour antiguo', target: { relationTo: 'tours', value: 42 } }
  const previous = { mainNavigation: [tour] }
  assert.doesNotThrow(() => settingsIssues(previous, true, fail, previous))
  assert.doesNotThrow(() => settingsIssues({ mainNavigation: [] }, true, fail, previous))
  assert.throws(() => settingsIssues(previous, true, fail, {}), /requiere una página/)
  assert.throws(() => settingsIssues({ mainNavigation: [tour, tour] }, true, fail, previous), /requiere una página/)
})

test('TER-40: una revisión TER-13 mantiene su evidencia con columnas nuevas vacías', () => {
  const legacy = { title: 'Histórico', mainNavigation: [{ label: 'Enlace', target: { relationTo: 'pages', value: 1 } }],
    footerNavigation: [] }
  // Canonical JSON stored by the original fingerprint function before TER-40.
  const canonical = '{"content":{"footerNavigation":[],"mainNavigation":[{"label":"Enlace","target":{"relationTo":"pages","value":1}}],"title":"Histórico"},"site":1}'
  const hash = createHash('sha256').update(canonical).digest('hex')
  const version = { ...legacy, favicon: null, footerColumns: [], mainNavigation: [
    { ...legacy.mainNavigation[0], linkKind: null, hidden: false, externalUrl: null, subItems: [] },
  ] }
  assert.equal(fingerprint(version, Object.keys(version), 1, 'site-settings'), hash)
  version.mainNavigation[0].hidden = true
  assert.notEqual(fingerprint(version, Object.keys(version), 1, 'site-settings'), hash)
})

test('TER-40: el DTO rechaza destinos privados, ocultos o activos en un agrupador', () => {
  const page = { kind: 'page', label: 'Página', pathname: '/recursos/' }
  const group = { kind: 'group', label: 'Grupo', children: [page] }
  const settings = { schemaVersion: 2, siteId: 'illapa-pt', title: 'Marca', locale: 'pt', market: 'BR',
    logo: null, favicon: null, socialLinks: [], mainNavigation: [group], footerNavigation: [], footerColumns: [] }
  assert.ok(isPublicSettingsV2(settings))
  for (const invalid of [{ ...group, target: { relationTo: 'pages', value: 1 } }, { ...group, pathname: '/foo/' },
    { ...group, children: [] }, { ...page, hidden: false }, { ...page, pathname: '//local/' },
    { kind: 'external', label: 'HTTPS', url: 'https://10.0.0.1/' }]) {
    assert.equal(isPublicSettingsV2({ ...settings, mainNavigation: [invalid] }), false)
  }
  assert.equal(isPublicSettingsV2({ ...settings, domains: ['private'] }), false)
})
