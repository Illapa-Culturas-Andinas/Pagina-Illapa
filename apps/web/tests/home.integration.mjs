import assert from 'node:assert/strict'
import test from 'node:test'

const origin = process.env.WEB_TEST_URL
assert.ok(origin, 'Set WEB_TEST_URL to a running Next.js server')
const preview = process.env.WEB_TEST_EXPECT_PREVIEW === 'true'
const markets = [
  { locale: 'en', path: '/', heading: 'An independent digital platform for Illapa', title: 'Illapa | Technical Preview' },
  { locale: 'es', path: '/es/', heading: 'Nueva plataforma digital de Illapa', title: 'Illapa | Vista previa técnica' },
  { locale: 'pt', path: '/pt/', heading: 'Nova plataforma digital da Illapa', title: 'Illapa | Prévia técnica' },
]

for (const market of markets) {
  test(`${market.path} renders the ${preview ? 'technical preview' : 'published home'} for ${market.locale}`, async () => {
    const { locale, path, heading, title } = market
    const response = await fetch(new URL(path, origin))
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.ok(html.includes(`<html lang="${locale}"`))
    assert.ok(html.includes('<meta name="robots" content="noindex, nofollow"'))
    const nav = html.match(/<nav\b[^>]*>(.*?)<\/nav>/s)?.[1]
    assert.ok(nav)
    const destinations = [...nav.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(link => link[1])

    if (preview) {
      assert.ok(html.includes(`<h1>${heading}</h1>`))
      assert.ok(html.includes(`<title>${title}</title>`))
      assert.ok(html.includes('role="status"'))
      assert.doesNotMatch(html, /Public (home|summary|SEO)/)
      assert.deepEqual(destinations, [])
    } else {
      assert.ok(html.includes(`<h1>Public home ${locale}</h1>`))
      assert.ok(html.includes(`<p>Public summary ${locale}</p>`))
      assert.ok(html.includes(`<title>Public SEO title ${locale}</title>`))
      assert.ok(html.includes(`<meta name="description" content="Public SEO description ${locale}"`))
      assert.doesNotMatch(html, /Unpublished title sentinel|role="status"/)
      assert.deepEqual(destinations, markets.map(({ path }) => path))
      assert.match(nav, /aria-current="page"/)
    }
  })
}
