// Deja junto al código compilado el visor de la documentación (Scalar), ya comprimido: se sirve desde la
// propia API, sin pedir nada a terceros, y la imagen de producción no necesita el paquete.
import { Buffer } from 'node:buffer'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { promisify } from 'node:util'
import { gzip } from 'node:zlib'

const entry = createRequire(import.meta.url).resolve('@scalar/api-reference')
const source = join(entry.slice(0, entry.lastIndexOf(join('api-reference', 'dist'))), 'api-reference')
const target = fileURLToPath(new URL('../dist/modules/docs/viewer.js.gz', import.meta.url))
const viewer = await readFile(join(source, 'dist/browser/standalone.js'))
const license = await readFile(join(source, 'LICENSE'), 'utf8')
await mkdir(dirname(target), { recursive: true })
await writeFile(
  target,
  await promisify(gzip)(Buffer.concat([Buffer.from(`/*!\n${license}\n*/\n`), viewer]), { level: 9 }),
)
