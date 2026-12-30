import assert from 'node:assert/strict'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'

test('la documentación se lee y se prueba sin pedir nada a terceros', async () => {
  const app = await createApp(readConfig({ API_PUBLIC_URL: 'https://api.example.test/', CMS_BRAND_NAME: 'A <b>' }))
  try {
    const home = await app.inject({ url: '/docs' })
    assert.equal(home.statusCode, 200)
    assert.match(home.headers['content-type'], /^text\/html/)
    const policy = home.headers['content-security-policy']
    assert.match(policy, /default-src 'none'/)
    assert.match(policy, /connect-src 'self'(;|$)/)
    const nonce = /'nonce-([^']+)'/.exec(policy)[1]
    assert.equal(home.body.split(`<script nonce="${nonce}"`).length, 3)
    assert.doesNotMatch(home.body, /https?:\/\/|A <b>/)

    const viewer = await app.inject({ url: '/docs/viewer.js', headers: { 'accept-encoding': 'gzip' } })
    assert.deepEqual([viewer.statusCode, viewer.headers['content-encoding']], [200, 'gzip'])
    assert.match(viewer.headers['cache-control'], /immutable/)
    const plain = await app.inject({ url: '/docs/viewer.js' })
    assert.equal(plain.headers['content-encoding'], undefined)
    assert.ok(gunzipSync(viewer.rawPayload).equals(plain.rawPayload))

    const spec = (await app.inject({ url: '/docs/openapi.json' })).json()
    assert.match(spec.info.title, /^A <b> · /)
    assert.equal(spec.servers[0].url, 'https://api.example.test')
    assert.match(spec.info.description, /https:\/\/api\.example\.test\/v1\//)
    assert.doesNotMatch(spec.info.description, /DIRECCION-DE-LA-API/)
    for (const hidden of ['keys.json', 'openapi', 'nada.json'])
      assert.equal((await app.inject({ url: `/docs/${hidden}` })).statusCode, 404, hidden)
  } finally {
    await app.close()
  }
})

test('los contratos internos solo aparecen si se pide, y sin botón de prueba', async () => {
  const app = await createApp(readConfig({ API_DOCS_INTERNAL: 'true' }))
  try {
    const { body } = await app.inject({ url: '/docs' })
    const { sources } = JSON.parse(/createApiReference\('#app', (.*)\)<\/script>/.exec(body)[1])
    assert.deepEqual([sources[0].hideTestRequestButton, sources[0].default], [false, true])
    assert.ok(sources.length > 5 && sources.slice(1).every(source => source.hideTestRequestButton))
    for (const { url } of sources) assert.ok((await app.inject({ url })).json().openapi, url)
  } finally {
    await app.close()
  }
})
