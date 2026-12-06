import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'

const upstream = process.env.CMS_TEST_REST_URL
assert.equal(upstream, 'http://127.0.0.1:31641', 'Run the disposable TER-40 CMS fixture first')

test('market routes preserve 404, report CMS failures and count fresh CMS reads', { timeout: 60_000 }, async t => {
  let unavailable = () => false
  let mismatch = false
  const observed = []
  const proxy = createServer(async (req, res) => {
    const url = new URL(req.url, upstream)
    observed.push(url.pathname + url.search)
    if (unavailable(url)) {
      res.writeHead(503).end('private-upstream-error')
      return
    }
    try {
      const source = await fetch(url)
      if (mismatch && url.pathname === '/public/v2/settings' && source.ok) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ ...await source.json(), locale: 'es' }))
        return
      }
      res.writeHead(source.status, { 'Content-Type': source.headers.get('content-type') ?? 'text/plain' })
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
    const start = performance.now()
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(15_000) })
    const html = await response.text()
    return { status: response.status, html, ms: Math.round(performance.now() - start) }
  }
  for (const [path, expected, count] of [
    ['/pt/recursos/', 200, 5], ['/pt/cultura/festivales/', 200, 7], ['/pt/ausente-ter40/', 404, 8],
  ]) {
    await read(path)
    const samples = []
    for (let sample = 0; sample < 5; sample++) {
      const { status, ms } = await read(path)
      assert.equal(status, expected, path)
      assert.equal(observed.length, count, JSON.stringify(observed))
      // Next renders the document metadata again for the 404 response.
      assert.equal(new Set(observed).size, expected === 404 ? count - 1 : count)
      samples.push(ms)
    }
    samples.sort((a, b) => a - b)
    t.diagnostic(path + ' → ' + expected + ', ' + count + ' CMS reads, median ' + samples[2] + ' ms, samples ' + samples.join(', '))
  }

  mismatch = true
  const locale = await read('/pt/recursos/')
  assert.match(locale.html, /<html lang="pt"/)
  assert.match(locale.html, /aria-label="Navegação principal"/)
  assert.match(locale.html, /aria-label="Redes sociais"/)
  assert.match(locale.html, /aria-label="Navegação do rodapé"/)
  assert.match(serverLog, /Locale differs from route market for illapa-pt/)
  mismatch = false

  for (const stage of ['/public/v2/page', '/public/v1/content', '/public/v1/term']) {
    unavailable = url => url.pathname === stage && url.searchParams.get('pathname') !== '/'
    const failure = await read('/pt/cultura/festivales/')
    assert.equal(failure.status, 500, stage)
    assert.doesNotMatch(failure.html, /private-upstream-error/)
  }
  unavailable = () => true
  const home = await read('/pt/')
  assert.equal(home.status, 200)
  assert.doesNotMatch(home.html, /<nav\b/)
})
