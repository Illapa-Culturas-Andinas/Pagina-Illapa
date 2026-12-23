import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import robots, { dynamic } from '../src/app/robots.ts'

const names = ['SITE_INDEXABLE', 'SITE_PUBLIC_URL', 'ALLOW_AI_CRAWLERS', 'WEB_URLS']
const initial = Object.fromEntries(names.map(name => [name, process.env[name]]))
afterEach(() => {
  for (const name of names) {
    if (initial[name] === undefined) delete process.env[name]
    else process.env[name] = initial[name]
  }
})

test('robots.txt se decide al servirlo, no al construir la imagen', () => {
  assert.equal(dynamic, 'force-dynamic')
  delete process.env.SITE_INDEXABLE
  assert.deepEqual(robots(), { rules: { userAgent: '*', disallow: '/' } })
  Object.assign(process.env, { SITE_INDEXABLE: 'true', SITE_PUBLIC_URL: 'https://acme.example/' })
  const open = robots()
  assert.equal(open.sitemap, 'https://acme.example/sitemap.xml')
  assert.ok(open.rules.every(rule => rule.allow === '/'))
  process.env.ALLOW_AI_CRAWLERS = 'false'
  const [everyone, assistants] = robots().rules
  assert.equal(everyone.allow, '/')
  assert.equal(assistants.disallow, '/')
})

test('el robots.txt de la raíz anuncia y deja rastrear los mercados publicados en carpetas de su dominio', () => {
  Object.assign(process.env, {
    SITE_INDEXABLE: 'true',
    SITE_PUBLIC_URL: 'https://acme.example',
    WEB_URLS:
      'https://acme.example,https://acme.example/es/, https://pt.acme.example,https://otro.example/fr,no-es-url',
  })
  const open = robots()
  assert.deepEqual(open.sitemap, ['https://acme.example/sitemap.xml', 'https://acme.example/es/sitemap.xml'])
  assert.deepEqual(open.rules[0].disallow, ['/preview/', '/api/', '/es/preview/', '/es/api/'])
  // Con la raíz cerrada, la carpeta se rastrea: es ella quien dice si se indexa.
  delete process.env.SITE_INDEXABLE
  const closed = robots()
  assert.deepEqual(closed.rules, { userAgent: '*', allow: ['/es/'], disallow: '/' })
  assert.deepEqual(closed.sitemap, ['https://acme.example/es/sitemap.xml'])
})
