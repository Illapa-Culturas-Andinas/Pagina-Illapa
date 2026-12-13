import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { normalizeFrontendOrigin, verifyFrontend } from '../src/operations/frontendIdentity.ts'

const identity = { kind: 'illapa-frontend', version: 1, sites: [
  { siteId: 'illapa-en', basePath: '/' }, { siteId: 'illapa-es', basePath: '/es/' }, { siteId: 'illapa-pt', basePath: '/pt/' },
] }

/** Un frontend de prueba en un puerto libre de la interfaz local. */
async function frontend(t, handler) {
  const requests = []
  const server = createServer((request, response) => {
    requests.push(request.url)
    handler(request, response)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.closeAllConnections(); server.close() })
  return { origin: 'http://127.0.0.1:' + server.address().port, port: server.address().port, requests }
}
const json = (value, status = 200) => (_request, response) => {
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(value))
}
const env = {}

test('HU-00: solo se admite el origen, http únicamente en direcciones locales', () => {
  for (const [input, origin] of [
    ['http://localhost:3000', 'http://localhost:3000'], ['http://localhost:3000/', 'http://localhost:3000'],
    ['  http://LOCALHOST:3000  ', 'http://localhost:3000'], ['http://127.0.0.1:3000', 'http://127.0.0.1:3000'],
    ['http://[::1]:3000', 'http://[::1]:3000'], ['http://localhost', 'http://localhost'], ['http://localhost:80', 'http://localhost'],
    ['https://www.illapa.example', 'https://www.illapa.example'], ['https://WWW.Illapa.Example:443/', 'https://www.illapa.example'],
    // El analizador de URL reduce las formas numéricas a la IP canónica antes de decidir.
    ['http://2130706433:3000', 'http://127.0.0.1:3000'], ['http://0x7f.1:3000', 'http://127.0.0.1:3000'],
    ['https://web.illapa.example:8443', 'https://web.illapa.example:8443'], ['https://localhost:3443', 'https://localhost:3443'],
  ]) assert.deepEqual(normalizeFrontendOrigin(input), { ok: true, origin }, input)

  for (const input of [
    null, undefined, 3, '', '   ', 'localhost:3000', 'www.illapa.example', '//www.illapa.example', 'ftp://www.illapa.example',
    'javascript:alert(1)', 'file:///etc/passwd',
    'http://www.illapa.example', 'http://illapa.example:3000', 'http://host.docker.internal:3000',
    'http://localhost:3000/es/', 'https://www.illapa.example/es', 'https://www.illapa.example/?a=1', 'https://www.illapa.example/#a',
    'https://www.illapa.example?', 'https://www.illapa.example#',
    'https://usuario:clave@www.illapa.example', 'https://usuario@www.illapa.example', 'http://usuario@localhost:3000',
    'http://192.168.1.10:3000', 'https://192.168.1.10', 'https://10.0.0.1', 'https://169.254.169.254', 'http://127.0.0.2:3000',
    'http://0.0.0.0:3000', 'http://2130706434:3000', 'https://[fe80::1]', 'https://[::ffff:127.0.0.1]', 'http://0x7f.2:3000',
    'https://intranet', 'https://localhost.', 'https://www.illapa.example.', 'http:\\\\localhost:3000', 'http://local host:3000',
    'https://' + 'a'.repeat(300) + '.example',
  ]) {
    const result = normalizeFrontendOrigin(input)
    assert.equal(result.ok, false, String(input))
    assert.equal(result.reason, 'formato')
    assert.ok(result.message.length > 10)
  }
})

test('HU-00, HU-01: una web que declara el sitio devuelve el origen normalizado y la ruta base de ese sitio', async t => {
  const web = await frontend(t, json(identity))
  for (const [siteId, basePath] of [['illapa-en', '/'], ['illapa-es', '/es/'], ['illapa-pt', '/pt/']]) {
    assert.deepEqual(await verifyFrontend(web.origin + '/', siteId, { env }), { ok: true, origin: web.origin, basePath })
  }
  // Un despliegue por mercado declara su único sitio en la raíz.
  const single = await frontend(t, json({ ...identity, sites: [{ siteId: 'illapa-es', basePath: '/' }] }))
  assert.deepEqual(await verifyFrontend(single.origin, 'illapa-es', { env }), { ok: true, origin: single.origin, basePath: '/' })
  // Con la barra final: sin ella el frontend (trailingSlash) responde 308.
  assert.deepEqual(new Set(web.requests), new Set(['/api/identity/']))
})

test('HU-00: un formato no admitido se rechaza sin consultar ninguna web', async () => {
  let calls = 0
  const fetch = async () => { calls += 1; return Response.json(identity) }
  for (const url of ['http://www.illapa.example', 'http://localhost:3000/es/', 'https://a:b@www.illapa.example', 'https://10.0.0.1']) {
    const result = await verifyFrontend(url, 'illapa-es', { env, fetch })
    assert.equal(result.ok, false)
    assert.equal(result.reason, 'formato')
  }
  assert.equal(calls, 0)
})

test('HU-00: web caída o lenta: no responde', async t => {
  const web = await frontend(t, json(identity))
  // Un puerto que acaba de quedar libre: nadie escucha en él.
  const closed = createServer()
  await new Promise(resolve => closed.listen(0, '127.0.0.1', resolve))
  const freePort = closed.address().port
  await new Promise(resolve => closed.close(resolve))
  const down = await verifyFrontend('http://127.0.0.1:' + freePort, 'illapa-es', { env })
  assert.equal(down.ok, false)
  assert.equal(down.reason, 'no-responde')
  assert.match(down.message, /no responde/)

  const slow = await frontend(t, (_request, response) => { setTimeout(() => json(identity)(_request, response), 2000).unref() })
  const started = Date.now()
  const late = await verifyFrontend(slow.origin, 'illapa-es', { env, timeoutMs: 200 })
  assert.equal(late.reason, 'no-responde')
  assert.ok(Date.now() - started < 1500, 'el límite de tiempo debe cortar la espera')

  // El límite cubre también la lectura del cuerpo, no solo las cabeceras.
  const stalled = await frontend(t, (_request, response) => { response.writeHead(200, { 'content-type': 'application/json' }); response.write('{"kind":') })
  assert.equal((await verifyFrontend(stalled.origin, 'illapa-es', { env, timeoutMs: 200 })).reason, 'no-responde')
  assert.equal((await verifyFrontend(web.origin, 'illapa-es', { env, timeoutMs: 2000 })).ok, true)
})

test('HU-00: no se siguen redirecciones', async t => {
  const target = await frontend(t, json(identity))
  for (const status of [301, 302, 307, 308]) {
    const redirecting = await frontend(t, (_request, response) => {
      response.writeHead(status, { location: target.origin + '/api/identity/' })
      response.end()
    })
    const result = await verifyFrontend(redirecting.origin, 'illapa-es', { env })
    assert.equal(result.ok, false, String(status))
    assert.equal(result.reason, 'no-es-illapa')
  }
  assert.deepEqual(target.requests, [], 'la web de destino de la redirección no debe consultarse')
})

test('HU-00: una respuesta ajena o excesiva no es un frontend de Illapa y no se muestra', async t => {
  const secret = 'contenido-remoto-que-no-debe-mostrarse'
  const responses = [
    (_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<html>${secret}</html>`) },
    json({ error: secret }, 404), json({ error: secret }, 500), json({ ok: true, secret }), json([identity]), json(null),
    json({ ...identity, version: 2 }), json({ ...identity, kind: secret }), json({ ...identity, extra: secret }),
    json({ ...identity, sites: [{ siteId: 'illapa-es', basePath: '/es/', extra: secret }] }),
    (_q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"kind":"illapa-frontend",') },
    // Excesiva con y sin Content-Length.
    json({ ...identity, sites: Array.from({ length: 64 }, (_, i) => ({ siteId: 'sitio-' + i, basePath: '/' + 'a'.repeat(230) + '/' })) }),
    (_q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.write(' '.repeat(40 * 1024)); r.end(JSON.stringify(identity)) },
  ]
  for (const [index, handler] of responses.entries()) {
    const web = await frontend(t, handler)
    const result = await verifyFrontend(web.origin, 'illapa-es', { env })
    assert.equal(result.ok, false, 'respuesta ' + index)
    assert.equal(result.reason, 'no-es-illapa', 'respuesta ' + index)
    assert.ok(!JSON.stringify(result).includes(secret), 'respuesta ' + index)
  }
  // Un cuerpo interminable se corta al superar el límite de tamaño, sin esperar al límite de tiempo.
  const endless = await frontend(t, (_q, r) => {
    r.writeHead(200, { 'content-type': 'application/json' })
    const timer = setInterval(() => r.write(' '.repeat(8 * 1024)), 5)
    r.on('close', () => clearInterval(timer))
  })
  const started = Date.now()
  assert.equal((await verifyFrontend(endless.origin, 'illapa-es', { env, timeoutMs: 4000 })).reason, 'no-es-illapa')
  assert.ok(Date.now() - started < 3000)
})

test('HU-00: un frontend de Illapa que sirve otros sitios se rechaza', async t => {
  const web = await frontend(t, json({ ...identity, sites: [{ siteId: 'illapa-en', basePath: '/' }] }))
  const result = await verifyFrontend(web.origin, 'illapa-es', { env })
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'otro-sitio')
  assert.match(result.message, /illapa-es/)
  assert.equal((await verifyFrontend(web.origin, 'illapa-en', { env })).ok, true)
})

test('HU-00: ILLAPA_LOCAL_FRONTEND_HOST sustituye solo el host de direcciones locales y conserva el puerto', async () => {
  const seen = []
  const fetch = async (url, options) => {
    seen.push(String(url))
    assert.equal(options.redirect, 'manual')
    assert.equal(options.cache, 'no-store')
    assert.ok(options.signal instanceof AbortSignal)
    return Response.json(identity)
  }
  const docker = { ILLAPA_LOCAL_FRONTEND_HOST: 'host.docker.internal' }
  // Se guarda la URL que usa el navegador; el host alternativo es solo para la consulta.
  assert.deepEqual(await verifyFrontend('http://localhost:3000', 'illapa-es', { env: docker, fetch }), { ok: true, origin: 'http://localhost:3000', basePath: '/es/' })
  assert.deepEqual(await verifyFrontend('http://127.0.0.1:4000/', 'illapa-es', { env: docker, fetch }), { ok: true, origin: 'http://127.0.0.1:4000', basePath: '/es/' })
  assert.deepEqual(await verifyFrontend('http://[::1]', 'illapa-es', { env: docker, fetch }), { ok: true, origin: 'http://[::1]', basePath: '/es/' })
  assert.deepEqual(await verifyFrontend('https://www.illapa.example', 'illapa-es', { env: docker, fetch }), { ok: true, origin: 'https://www.illapa.example', basePath: '/es/' })
  assert.deepEqual(await verifyFrontend('http://localhost:3000', 'illapa-es', { env: {}, fetch }), { ok: true, origin: 'http://localhost:3000', basePath: '/es/' })
  assert.deepEqual(await verifyFrontend('http://localhost:3000', 'illapa-es', { env: { ILLAPA_LOCAL_FRONTEND_HOST: '  ' }, fetch }), { ok: true, origin: 'http://localhost:3000', basePath: '/es/' })
  assert.deepEqual(seen, [
    'http://host.docker.internal:3000/api/identity/', 'http://host.docker.internal:4000/api/identity/',
    'http://host.docker.internal/api/identity/', 'https://www.illapa.example/api/identity/',
    'http://localhost:3000/api/identity/', 'http://localhost:3000/api/identity/',
  ])
  // Un valor que no es un nombre de host no se usa para construir la consulta.
  for (const value of ['evil.example/ruta', 'a b', 'usuario@host', 'host:8080', 'http://host', '-host', '[::1]']) {
    const before = seen.length
    const result = await verifyFrontend('http://localhost:3000', 'illapa-es', { env: { ILLAPA_LOCAL_FRONTEND_HOST: value }, fetch })
    assert.equal(result.ok, false, value)
    assert.equal(result.reason, 'configuracion')
    assert.equal(seen.length, before)
  }
})
