
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'

const upstream = new URL(process.env.CMS_TEST_REST_URL ?? '')
assert.equal(upstream.hostname, '127.0.0.1', 'Use the disposable TER-13 CMS fixture')

test('production routes, governed listing, withdrawal and CMS errors', { timeout: 90_000 }, async t => {
  let unavailable = () => false
  let withdrawnHome = false
  const observed = []
  const proxy = createServer(async (req, res) => {
    const url = new URL(req.url, upstream)
    observed.push(url.pathname + url.search)
    if (unavailable(url)) {
      res.writeHead(503).end('private-upstream-error')
      return
    }
    if (withdrawnHome && url.pathname === '/public/v2/route' &&
      url.searchParams.get('siteId') === 'illapa-en' && url.searchParams.get('path') === '/') {
      res.writeHead(404, { 'content-type': 'application/json' }).end('{"error":{"code":"NOT_FOUND","message":"Content unavailable"}}')
      return
    }
    try {
      const source = await fetch(url)
      res.writeHead(source.status, { 'content-type': source.headers.get('content-type') ?? 'text/plain' })
      res.end(Buffer.from(await source.arrayBuffer()))
    } catch {
      res.writeHead(502).end()
    }
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  t.after(() => new Promise(resolve => proxy.close(resolve)))

  const web = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', '0'], {
    env: { ...process.env, CMS_BASE_URL: 'http://127.0.0.1:' + proxy.address().port },
    windowsHide: true,
  })
  t.after(() => web.kill())
  const exited = once(web, 'exit')
  let serverLog = ''
  web.stderr.on('data', chunk => { serverLog += chunk })
  const origin = await Promise.race([
    (async () => {
      let stdout = ''
      for await (const chunk of web.stdout.iterator({ destroyOnReturn: false })) {
        stdout += chunk
        const url = stdout.match(/http:\/\/(?:127\.0\.0\.1|localhost):[1-9]\d*/)?.[0]
        if (url && stdout.includes('Ready')) return url
      }
      throw new Error(serverLog || stdout)
    })(),
    exited.then(([code]) => { throw new Error('Next exited: ' + code + '\n' + serverLog) }),
  ])

  const read = async path => {
    observed.length = 0
    const started = performance.now()
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(20_000) })
    const html = await response.text()
    return { status: response.status, html, ms: Math.round(performance.now() - started), requests: [...observed] }
  }

  for (const [path, expected, text, count] of [
    ['/', 200, /<h2[^>]*>Componente de portada en<\/h2>/, 4],
    ['/destinos/cusco/a-primaria/', 200, /<h2[^>]*>Visible<\/h2>/, 5],
    ['/destinos/cusco/', 200, /fixture-000/, 6],
  ]) {
    await read(path)
    const samples = []
    for (let sample = 0; sample < 12; sample++) {
      const { status, html, ms, requests } = await read(path)
      assert.equal(status, expected, path)
      assert.match(html, text)
      assert.equal(requests.length, count, JSON.stringify(requests))
      assert.equal(new Set(requests).size, count, 'metadata and rendering share the read')
      assert.ok(requests.every(request => !request.startsWith('/public/v1/')))
      samples.push(ms)
    }
    samples.sort((a, b) => a - b)
    t.diagnostic(`${path} → ${count} lecturas HTTP al CMS; p50 ${samples[5]} ms, p95 ${samples[11]} ms; muestras ${samples.join(', ')}`)
  }

  for (const alias of ['/destinos/cusco/a_primaria/', '/destinos/cusco/a--primaria/']) {
    const response = await fetch(origin + alias, { redirect: 'manual' })
    assert.equal(response.status, 308, alias)
    assert.equal(new URL(response.headers.get('location'), origin).pathname, '/destinos/cusco/a-primaria/')
  }
  // No redirect towards a route this site does not publish: absent target, or another site's page.
  for (const alias of ['/ausente--ter13/', '/pt/sobre--nos/', '/pt/destinos/cusco/a_primaria/']) {
    const response = await fetch(origin + alias, { redirect: 'manual' })
    assert.equal(response.status, 404, alias)
    assert.equal(response.headers.get('location'), null, alias)
  }

  const category = await read('/destinos/cusco/')
  const next = category.html.match(/href="([^"]+cursor=[^"]+)"/)?.[1]
  assert.ok(next)
  const second = await read(next)
  assert.equal(second.status, 200)
  assert.doesNotMatch(second.html, /fixture-000/)
  assert.match(second.html, /fixture-013/)

  const absent = await read('/ausente-ter13/')
  assert.equal(absent.status, 404)
  const robots = await read('/robots.txt')
  assert.equal(robots.status, 200)
  assert.equal(robots.requests.length, 0)

  for (const [path, operation] of [['/', 'route'], ['/destinos/cusco/a-primaria/', 'route'], ['/destinos/cusco/', 'listing']]) {
    unavailable = url => url.pathname === '/public/v2/' + operation &&
      (operation === 'listing' || url.searchParams.get('path') === path)
    const failure = await read(path)
    assert.equal(failure.status, 500, path)
    assert.doesNotMatch(failure.html, /private-upstream-error/)
  }
  unavailable = () => false
  withdrawnHome = true
  const withdrawn = await read('/')
  assert.equal(withdrawn.status, 200)
  assert.doesNotMatch(withdrawn.html, /Componente de portada en|Portada en/)
})
