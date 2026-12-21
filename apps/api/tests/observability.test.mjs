import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace'
import { createApp } from '../dist/bootstrap/bootstrap.js'
import { readConfig } from '../dist/core/config.js'
import { stored } from '../dist/core/fault.js'
import { requestScope, setLog } from '../dist/core/log.js'
import { Telemetry } from '../dist/core/telemetry.js'

const token = 'm'.repeat(40)
const web = 'https://acme.example'
const lines = () => {
  const written = []
  return { written, stream: { write: line => written.push(JSON.parse(line)) } }
}
const scrape = async telemetry => {
  const { resourceMetrics } = await telemetry.prometheus.collect()
  return resourceMetrics.scopeMetrics.flatMap(scope => scope.metrics)
}
const capture = level => {
  const seen = []
  const skip = () => {}
  setLog({ info: skip, warn: skip, error: skip, [level]: (fields, message) => seen.push({ ...fields, message }) })
  return seen
}

test('cada petición lleva su identificador y deja una línea JSON con la ruta, el estado y la duración', async () => {
  const { written, stream } = lines()
  const app = await createApp(readConfig({ LOG_LEVEL: 'info', INQUIRY_ORIGINS: web }), { logStream: stream })
  const server = app.getHttpAdapter().getInstance()
  const reviews = '/v1/reviews?source=google&place=ChIJsecreto&language=es'
  try {
    const fresh = await server.inject({ method: 'GET', url: reviews })
    assert.match(fresh.headers['x-request-id'], /^[0-9a-f-]{36}$/, 'sin identificador de entrada, uno nuevo')
    const given = await server.inject({
      method: 'GET',
      url: reviews,
      headers: { origin: web, 'x-request-id': 'pedido-12345678', authorization: 'Bearer secreto-del-cliente' },
    })
    assert.equal(given.headers['x-request-id'], 'pedido-12345678', 'se respeta el de quien llama')
    const forged = await server.inject({ method: 'GET', url: '/nada', headers: { 'x-request-id': 'con espacios' } })
    assert.match(forged.headers['x-request-id'], /^[0-9a-f-]{36}$/, 'uno con mala forma se sustituye')
    await server.inject({ method: 'GET', url: '/v1/health' })

    const requests = written.filter(line => line.msg === 'request')
    assert.equal(requests.length, 3, 'la comprobación de salud no escribe')
    const line = requests[1]
    assert.deepEqual(
      [line.level, line.service, line.request, line.method, line.route, line.status],
      ['error', 'platform-api', 'pedido-12345678', 'GET', '/v1/reviews', 503],
    )
    assert.ok(Number.isFinite(line.ms) && !Number.isNaN(Date.parse(line.time)))
    assert.deepEqual([requests[0].level, requests[0].status], ['info', 403])
    assert.deepEqual([requests[2].route, requests[2].level, requests[2].status], ['unmatched', 'info', 404])
    const everything = JSON.stringify(written)
    assert.ok(!/ChIJsecreto|secreto-del-cliente|language=es/.test(everything), 'ni la consulta ni las credenciales')
  } finally {
    await app.close()
    setLog(null)
  }
})

test('sin nivel de registro una aplicación de pruebas calla, y un nivel desconocido no arranca', async () => {
  const { written, stream } = lines()
  const app = await createApp(readConfig({}), { logStream: stream })
  await app.getHttpAdapter().getInstance().inject({ method: 'GET', url: '/nada' })
  await app.close()
  setLog(null)
  assert.equal(written.length, 0)
  assert.throws(() => readConfig({ LOG_LEVEL: 'ruidoso' }))
  assert.throws(() => readConfig({ OTEL_TRACES_SAMPLER_ARG: '2' }))
  assert.throws(() => readConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'colector:4318' }))
  const { telemetry } = readConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://colector:4318/', METRICS_TOKEN: 'corto' })
  assert.deepEqual(telemetry, {
    logLevel: undefined,
    metricsToken: undefined,
    tracesUrl: 'http://colector:4318/v1/traces',
    sampleRatio: 1,
    serviceName: 'platform-api',
  })
})

test('un fallo inesperado queda escrito con su tipo y su traza de pila, sin el mensaje', async () => {
  const errors = capture('error')
  try {
    await assert.rejects(
      stored(async () => {
        throw new TypeError('contraseña=hunter2 en la cadena de conexión')
      }),
      error => error.code === 'temporarily_unavailable',
    )
  } finally {
    setLog(null)
  }
  assert.equal(errors.length, 1)
  assert.deepEqual([errors[0].message, errors[0].error], ['repository failed', 'TypeError'])
  assert.match(errors[0].stack, /observability\.test\.mjs/)
})

test('GET /metrics: cerrado sin token, y con él entrega las peticiones por ruta y estado', async () => {
  const closed = await createApp(readConfig({}))
  const open = await createApp(readConfig({ METRICS_TOKEN: token, INQUIRY_ORIGINS: web }))
  const server = open.getHttpAdapter().getInstance()
  const read = (app, authorization) =>
    app
      .getHttpAdapter()
      .getInstance()
      .inject({ method: 'GET', url: '/metrics', headers: authorization ? { authorization } : {} })
  try {
    assert.equal((await read(closed, 'Bearer ' + token)).statusCode, 404, 'sin la variable, la ruta no existe')
    assert.equal((await read(open)).statusCode, 403)
    assert.equal((await read(open, 'Bearer ' + 'x'.repeat(40))).statusCode, 403)
    await server.inject({ method: 'GET', url: '/v1/health' })
    await server.inject({
      method: 'GET',
      url: '/v1/reviews?source=google&place=ChIJa&language=es',
      headers: { origin: web },
    })
    const metrics = await read(open, 'Bearer ' + token)
    assert.equal(metrics.statusCode, 200)
    assert.match(metrics.headers['content-type'], /^text\/plain/)
    const counted = (route, status) =>
      metrics.body
        .split('\n')
        .some(
          line =>
            line.startsWith('http_server_request_duration_count{') &&
            line.includes('http_route="' + route + '"') &&
            line.includes('http_response_status_code="' + status + '"') &&
            line.endsWith(' 1'),
        )
    assert.ok(counted('/v1/health', 200), metrics.body.slice(0, 600))
    assert.ok(counted('/v1/reviews', 503))
    assert.match(metrics.body, /^process_memory_rss\{[^}]*\} \d+$/m)
    assert.ok(!metrics.body.includes('ChIJa'), 'la dirección real nunca es una etiqueta')
  } finally {
    await closed.close()
    await open.close()
    setLog(null)
  }
})

test('trazas: continúa la de quien llama, cuelga las llamadas salientes y solo la propaga a servicios propios', async () => {
  const exporter = new InMemorySpanExporter()
  const telemetry = new Telemetry(readConfig({}).telemetry, exporter)
  const trace = '0af7651916cd43dd8448eb211c80319c'
  const span = telemetry.serverSpan('GET', { traceparent: '00-' + trace + '-b7ad6b7169203331-01' })
  let own, third
  const skip = () => {}
  await requestScope.run({ log: { info: skip, warn: skip, error: skip }, span }, async () => {
    await telemetry.observe('assistant', async headers => (own = headers), { propagate: true })
    await telemetry.observe('google-places', async headers => (third = headers))
    await assert.rejects(
      telemetry.observe('tripadvisor', async () => {
        throw Object.assign(new Error('x'), { reason: 'timeout' })
      }),
    )
  })
  telemetry.requestDone(span, 'GET', '/v1/reviews', 503, 12)
  const calls = (await scrape(telemetry)).find(metric => metric.descriptor.name === 'outbound.request.duration')
  await telemetry.flush()

  const spans = exporter.getFinishedSpans()
  assert.deepEqual(
    spans.map(item => item.name),
    ['assistant', 'google-places', 'tripadvisor', 'GET /v1/reviews'],
  )
  const server = spans[3]
  assert.equal(server.spanContext().traceId, trace, 'la traza de quien llama')
  assert.equal(server.parentSpanContext.spanId, 'b7ad6b7169203331')
  assert.deepEqual(
    [server.attributes['http.route'], server.attributes['http.response.status_code']],
    ['/v1/reviews', 503],
  )
  assert.ok(spans.slice(0, 3).every(item => item.parentSpanContext.spanId === server.spanContext().spanId))
  assert.equal(own.traceparent, '00-' + trace + '-' + spans[0].spanContext().spanId + '-01')
  assert.deepEqual(third, {}, 'a un tercero no se le envía la traza')
  assert.deepEqual(
    calls.dataPoints.map(point => [point.attributes.target, point.attributes.outcome, point.value.count]),
    [
      ['assistant', 'ok', 1],
      ['google-places', 'ok', 1],
      ['tripadvisor', 'timeout', 1],
    ],
  )
  await telemetry.shutdown()
})

test('sin colector no hay trazas, pero las llamadas se miden y los trabajos fallidos se cuentan', async () => {
  const telemetry = new Telemetry(readConfig({}).telemetry)
  assert.equal(telemetry.serverSpan('GET', {}), undefined)
  const sent = await telemetry.observe('assistant', async headers => Object.keys(headers).length, { propagate: true })
  assert.equal(sent, 0)
  const errors = capture('error')
  telemetry.jobFailed('inquiry-delivery')(new Error('sin correo'))
  setLog(null)
  const metrics = await scrape(telemetry)
  await telemetry.shutdown()
  const failures = metrics.find(metric => metric.descriptor.name === 'job.failures')
  assert.deepEqual(
    failures.dataPoints.map(point => [point.attributes.job, point.value]),
    [['inquiry-delivery', 1]],
  )
  assert.deepEqual([errors[0].message, errors[0].job, errors[0].error], ['job failed', 'inquiry-delivery', 'Error'])
})

test('un trabajo de limpieza corre con su módulo, anota sus fallos y se detiene con él', async () => {
  const { recurring } = await import('../dist/core/job.js')
  let runs = 0
  const failures = []
  const job = recurring(
    20,
    async () => {
      if (++runs === 2) throw new Error('falló la segunda')
      return runs
    },
    error => failures.push(error.message),
  )
  job.onModuleInit()
  // Se espera a las vueltas, no a un tiempo fijo: con la máquina cargada los temporizadores se retrasan.
  for (let waited = 0; runs < 3 && waited < 5000; waited += 10) await sleep(10)
  job.onModuleDestroy()
  const seen = runs
  await sleep(60)
  assert.ok(seen >= 3 && runs === seen, `vueltas: ${seen}, después de detenerlo: ${runs}`)
  assert.deepEqual(failures, ['falló la segunda'])
  const idle = recurring(10, null, () => {})
  idle.onModuleInit()
  idle.onModuleDestroy()
})
