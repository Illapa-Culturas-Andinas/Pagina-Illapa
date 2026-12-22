import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import robots, { dynamic } from '../src/app/robots.ts'

const names = ['SITE_INDEXABLE', 'SITE_PUBLIC_URL', 'ALLOW_AI_CRAWLERS']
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
