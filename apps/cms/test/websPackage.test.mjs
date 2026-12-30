// Paquete de las webs para un alojamiento aparte: solo para quien tiene el secreto, y solo si está completo.
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { websEndpoints } from '../src/shared/websPackage.ts'

const secret = 's'.repeat(40)
const call = (name, reader = secret) =>
  websEndpoints
    .find(endpoint => endpoint.path === `/webs/${name}`)
    .handler({ headers: new Headers({ 'x-platform-reader': reader }) })

test('webs: la versión y su paquete se entregan solo con el secreto', async t => {
  const directory = await mkdtemp(path.join(tmpdir(), 'webs-'))
  const before = { ...process.env }
  t.after(async () => {
    process.env = before
    await rm(directory, { recursive: true })
  })
  process.env.CMS_READER_SECRET = secret
  delete process.env.WEBS_PACKAGE_DIR
  assert.equal((await call('release')).status, 404, 'sin carpeta no hay ruta')

  process.env.WEBS_PACKAGE_DIR = directory
  assert.equal((await call('release')).status, 404, 'sin paquete todavía')
  const manifest = { version: '0.1.0-main.7.abcdef1', sha256: 'a'.repeat(64) }
  await writeFile(path.join(directory, 'release.json'), JSON.stringify(manifest))
  assert.deepEqual(await (await call('release')).json(), { ...manifest, images: '' })
  assert.equal((await call('package')).status, 404, 'el aviso sin su archivo no sirve nada')
  await writeFile(path.join(directory, `webs-${manifest.version}.tar.gz`), 'contenido')
  const sent = await call('package')
  assert.equal(sent.headers.get('content-length'), '9')
  assert.equal(await sent.text(), 'contenido')
  for (const name of ['release', 'package']) assert.equal((await call(name, 'otro')).status, 404)

  assert.equal((await call('access')).status, 404)
  await writeFile(path.join(directory, 'access'), 'cifrado')
  assert.equal(await (await call('access', '')).text(), 'cifrado', 'va cifrado: no pide el secreto que entrega')

  await writeFile(path.join(directory, 'release.json'), JSON.stringify({ ...manifest, version: '../../etc' }))
  assert.equal((await call('package')).status, 404, 'una versión con ruta no se acepta')
})
