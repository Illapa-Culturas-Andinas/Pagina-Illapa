import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { createServer as createHttp } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { imagePath, imagesAudience, removalOf } from '@platform/kernel/images'
import { signBody } from '@platform/kernel/token'
import sharp from 'sharp'
import { maxImageBytes, readConfig } from '../dist/config.js'
import { createServer } from '../dist/server.js'

const secret = 's'.repeat(40)
const cleanup = []
after(async () => {
  for (const undo of cleanup.reverse()) await undo()
})

async function start(options = {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'images-'))
  const server = await createServer({ directory, secret, ...options })
  cleanup.push(async () => {
    await server.close()
    await rm(directory, { recursive: true })
  })
  return { server, directory }
}

const authorization = (content, key = secret, audience = imagesAudience) => ({
  authorization: `Bearer ${signBody(content, key, audience, 'cms')}`,
})
const upload = (server, body, headers = authorization(body)) =>
  server.inject({
    method: 'POST',
    url: '/v1/images',
    headers: { 'content-type': 'application/octet-stream', ...headers },
    payload: body,
  })
const picture = (width, height, extra = {}) =>
  sharp({ create: { width, height, channels: 3, background: '#446688', ...extra } })
const photo = (width, height) =>
  picture(width, height, { noise: { type: 'gaussian', mean: 120, sigma: 25 } })
    .jpeg({ quality: 95 })
    .toBuffer()

/** Las versiones de la foto entera, sin los recortes. */
const whole = variants => variants.filter(({ frame }) => !frame)

test('una foto se guarda en varios anchos, en WebP y mucho más ligera, y se sirve en su dirección', async () => {
  const { server } = await start()
  const original = await photo(2400, 1600)
  const saved = await upload(server, original)
  assert.equal(saved.statusCode, 201)
  const { id, variants } = saved.json()
  assert.deepEqual(
    whole(variants).map(({ width, height }) => [width, height]),
    [
      [480, 320],
      [720, 480],
      [1200, 800],
      [1920, 1280],
    ],
  )
  assert.ok(whole(variants).at(-1).bytes < original.length / 2)

  for (const { frame, width, height, bytes } of variants) {
    const file = await server.inject(imagePath('es', 'camino-inca', id, width, frame))
    assert.equal(file.statusCode, 200)
    assert.equal(file.headers['content-type'], 'image/webp')
    assert.match(file.headers['cache-control'], /immutable/)
    assert.equal(file.headers['cross-origin-resource-policy'], 'cross-origin')
    assert.equal(file.rawPayload.length, bytes)
    const read = await sharp(file.rawPayload).metadata()
    assert.deepEqual([read.format, read.width, read.height], ['webp', width, height])
  }
  assert.equal((await server.inject(imagePath('pt', 'trilha-inca', id, 1920))).statusCode, 200, 'otro mercado')
  const long = imagePath('es', 'vistadome-o-expedition-'.repeat(9).slice(0, 199), id, 480)
  assert.equal((await server.inject(long)).statusCode, 200, 'un nombre muy largo')
  const head = await server.inject({ method: 'HEAD', url: imagePath('es', 'x', id, 480) })
  assert.equal(head.statusCode, 200)
  assert.equal(head.headers['content-length'], String(variants[0].bytes))
})

test('cada forma de las plantillas tiene su recorte, sin deformar y con el punto de interés dentro', async () => {
  const { server } = await start()
  // Un cuadrado rojo a la derecha de una foto azul: es lo que no se puede perder.
  const image = await picture(1600, 800)
    .composite([
      { input: { create: { width: 200, height: 200, channels: 3, background: '#ff0000' } }, left: 1300, top: 300 },
    ])
    .jpeg({ quality: 95 })
    .toBuffer()
  const at = async focus => {
    const saved = await server.inject({
      method: 'POST',
      url: `/v1/images${focus}`,
      headers: { 'content-type': 'application/octet-stream', ...authorization(image) },
      payload: image,
    })
    const { id, variants } = saved.json()
    const file = await server.inject(imagePath('es', '', id, 480, '3x4'))
    const { data, info } = await sharp(file.rawPayload).raw().toBuffer({ resolveWithObject: true })
    let left = info.width
    let right = 0
    let top = info.height
    let bottom = 0
    for (let index = 0; index < data.length; index += info.channels) {
      if (data[index] < 200) continue
      const pixel = index / info.channels
      left = Math.min(left, pixel % info.width)
      right = Math.max(right, pixel % info.width)
      top = Math.min(top, Math.floor(pixel / info.width))
      bottom = Math.max(bottom, Math.floor(pixel / info.width))
    }
    return { variants, mark: [right - left + 1, bottom - top + 1] }
  }
  const { variants, mark } = await at('?x=90&y=50')
  assert.deepEqual(
    variants.filter(({ frame }) => frame).map(({ frame, width, height }) => [frame, width, height]),
    [
      ['3x2', 480, 320],
      ['3x2', 720, 480],
      ['3x2', 1200, 800],
      ['3x4', 480, 640],
      ['3x4', 600, 800],
      ['1x1', 240, 240],
      ['1x1', 480, 480],
      ['1x1', 720, 720],
    ],
    'la foto ya es 2:1: ese recorte no se repite',
  )
  assert.ok(Math.abs(mark[0] - 160) <= 4 && Math.abs(mark[1] - 160) <= 4, `sigue cuadrado: ${mark}`)
  assert.ok((await at('?x=nada')).mark[0] < 0, 'sin punto de interés, el recorte sale del centro')
})

test('una imagen pequeña no se amplía, y una transparente lo sigue siendo', async () => {
  const { server } = await start()
  const logo = await sharp({ create: { width: 600, height: 200, channels: 4, background: '#ff000040' } })
    .png()
    .toBuffer()
  const { id, variants } = (await upload(server, logo)).json()
  assert.deepEqual(
    variants.map(variant => variant.width),
    [480, 600],
  )
  const file = await server.inject(imagePath('en', '', id, 600))
  const { data } = await sharp(file.rawPayload).raw().toBuffer({ resolveWithObject: true })
  assert.equal((await sharp(file.rawPayload).metadata()).hasAlpha, true)
  assert.ok(Math.abs(data[3] - 0x40) <= 2)
})

test('una foto de móvil sale derecha y sin los datos de la cámara', async () => {
  const { server } = await start()
  const sideways = await picture(800, 400)
    .jpeg()
    .withExif({ IFD0: { Copyright: 'privado' }, IFD3: { GPSLatitudeRef: 'S' } })
    .withMetadata({ orientation: 6 })
    .toBuffer()
  const { id, variants } = (await upload(server, sideways)).json()
  assert.deepEqual([whole(variants).at(-1).width, whole(variants).at(-1).height], [400, 800])
  const read = await sharp((await server.inject(imagePath('es', '', id, 400))).rawPayload).metadata()
  assert.equal(read.exif, undefined)
})

test('solo el CMS sube y borra, y solo imágenes', async () => {
  const { server, directory } = await start()
  const image = await photo(500, 300)
  for (const headers of [
    {},
    authorization(image, 'x'.repeat(40)),
    authorization(image, secret, 'platform-api'),
    authorization('otro contenido'),
  ])
    assert.equal((await upload(server, image, headers)).statusCode, 403)
  for (const content of ['no es una imagen', '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'])
    assert.equal((await upload(server, Buffer.from(content))).statusCode, 422)
  const json = await server.inject({
    method: 'POST',
    url: '/v1/images',
    headers: { 'content-type': 'application/json', ...authorization('{}') },
    payload: '{}',
  })
  assert.equal(json.statusCode, 415)
  assert.deepEqual(await readdir(directory), ['.incoming'], 'nada queda guardado')

  const { id } = (await upload(server, image)).json()
  const url = imagePath('es', '', id, 480)
  const remove = headers => server.inject({ method: 'DELETE', url: `/v1/images/${id}`, headers })
  assert.equal((await remove({})).statusCode, 403)
  assert.equal((await remove(authorization(removalOf('f'.repeat(16))))).statusCode, 403, 'permiso para otra imagen')
  assert.equal((await server.inject(url)).statusCode, 200)
  assert.equal((await remove(authorization(removalOf(id)))).statusCode, 204)
  assert.equal((await remove(authorization(removalOf(id)))).statusCode, 204, 'se puede repetir')
  const gone = await server.inject(url)
  assert.equal(gone.statusCode, 404)
  assert.equal(gone.headers['cache-control'], 'no-store')
})

test('solo se guarda WebP: el archivo subido no queda en el disco', async () => {
  const { server, directory } = await start()
  const { id } = (await upload(server, await photo(500, 300))).json()
  const files = await readdir(path.join(directory, id.slice(0, 2), id))
  assert.deepEqual(files.sort(), [
    '1x1-240.webp',
    '1x1-300.webp',
    '2x1-500.webp',
    '3x2-450.webp',
    '3x4-225.webp',
    '480.webp',
    '500.webp',
  ])
  assert.equal((await server.inject(`/es/${id}-999.webp`)).statusCode, 404)
  assert.equal((await server.inject('/health')).statusCode, 200)
})

test('una foto con muchísimo detalle también cabe en el peso máximo', async () => {
  const { server } = await start()
  const { variants } = (await upload(server, await photo(1900, 900))).json()
  assert.ok(
    variants.every(({ bytes }) => bytes <= maxImageBytes),
    JSON.stringify(variants),
  )
})

test('un logotipo queda idéntico, y un WebP ya optimizado no se vuelve a comprimir', async () => {
  const { server } = await start()
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><circle cx="50" cy="50" r="40" fill="#c33"/></svg>'
  const logo = await sharp(Buffer.from(svg)).png().toBuffer()
  const { id } = (await upload(server, logo)).json()
  const pixels = image => sharp(image).ensureAlpha().raw().toBuffer()
  const visible = data => data.filter((_, index) => data[index - (index % 4) + 3])
  const published = (await server.inject(imagePath('es', '', id, 300))).rawPayload
  assert.deepEqual(visible(await pixels(published)), visible(await pixels(logo)))

  const optimized = await sharp(await photo(400, 300))
    .webp({ quality: 40 })
    .toBuffer()
  const kept = (await upload(server, optimized)).json()
  assert.deepEqual((await server.inject(imagePath('es', '', kept.id, 400))).rawPayload, optimized)
})

/** Servicio con la forma de la API de iLoveIMG. */
async function simulated(answer = {}) {
  const calls = []
  let uploaded
  const http = createHttp(async (request, response) => {
    const chunks = []
    for await (const chunk of request) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const step = request.url.split('/')[2]
    calls.push({ step, key: request.headers['x-api-key'], body: step === 'process' ? JSON.parse(body) : null })
    if (answer.status) return response.writeHead(answer.status).end()
    const json = value => response.setHeader('content-type', 'application/json').end(JSON.stringify(value))
    if (step === 'start')
      return json({
        server: answer.server ?? `127.0.0.1:${http.address().port}`,
        task: 'tarea-1',
        remaining_credits: 9,
      })
    if (step === 'upload') {
      const form = await new globalThis.Response(body, {
        headers: { 'content-type': request.headers['content-type'] },
      }).formData()
      assert.equal(form.get('task'), 'tarea-1')
      uploaded = Buffer.from(await form.get('file').arrayBuffer())
      return json({ server_filename: 'archivo.jpg' })
    }
    if (step === 'process') return json({ status: 'TaskSuccess' })
    const { pixels_width: width } = calls.findLast(call => call.step === 'process').body
    response.end(
      await sharp(uploaded)
        .resize({ width: answer.width ?? width })
        .jpeg()
        .toBuffer(),
    )
  })
  await new Promise(resolve => http.listen(0, '127.0.0.1', resolve))
  cleanup.push(() => http.close())
  return { calls, iloveimg: { key: 'clave', url: `http://127.0.0.1:${http.address().port}` } }
}

test('con clave de iLoveIMG redimensiona su API, una tarea por ancho, y Squoosh comprime', async () => {
  const { calls, iloveimg } = await simulated()
  const { server } = await start({ iloveimg })
  const { variants } = (await upload(server, await photo(1000, 500))).json()
  assert.deepEqual(
    whole(variants).map(({ width, height }) => [width, height]),
    [
      [480, 240],
      [720, 360],
      [1000, 500],
    ],
  )
  const steps = ['start', 'upload', 'process', 'download']
  assert.deepEqual(
    calls.map(call => call.step),
    [...steps, ...steps],
    'el ancho original no gasta créditos',
  )
  assert.ok(calls.every(call => call.key === 'clave'))
  assert.deepEqual(calls[2].body, {
    task: 'tarea-1',
    tool: 'resizeimage',
    files: [{ server_filename: 'archivo.jpg', filename: 'image.jpg' }],
    resize_mode: 'pixels',
    pixels_width: 480,
    pixels_height: 240,
    maintain_ratio: true,
    no_enlarge_if_smaller: true,
  })
})

test('si iLoveIMG falla, la imagen se publica igual y la clave no sale hacia otro servidor', async () => {
  for (const answer of [{ status: 402 }, { server: 'ajeno.example' }, { width: 50 }]) {
    const { calls, iloveimg } = await simulated(answer)
    const { server } = await start({ iloveimg })
    const saved = await upload(server, await photo(1000, 500))
    assert.equal(saved.statusCode, 201, JSON.stringify(answer))
    assert.deepEqual(
      whole(saved.json().variants).map(variant => variant.width),
      [480, 720, 1000],
    )
    assert.equal(calls.filter(call => call.step === 'start').length, 1, 'no insiste con cada ancho')
  }
})

test('la configuración exige el secreto del CMS; iLoveIMG es opcional', () => {
  assert.throws(() => readConfig({}), /PLATFORM_TOKEN_SECRET/)
  assert.equal(readConfig({ PLATFORM_TOKEN_SECRET: secret, ILOVEIMG_SECRET_KEY: '' }).iloveimg, undefined)
  assert.deepEqual(readConfig({ PLATFORM_TOKEN_SECRET: secret, ILOVEIMG_SECRET_KEY: ' k ' }).iloveimg, {
    key: 'k',
    url: 'https://api.ilovepdf.com',
  })
})
