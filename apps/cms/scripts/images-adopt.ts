import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload } from 'payload'
import config from '../src/payload.config.ts'
import { imagesPublicUrl } from '../src/shared/images.ts'
import { removeImage, storeImage } from '../src/shared/imageStore.ts'

/**
 * Lleva al servicio de imágenes las que ya estaban en la biblioteca: las guardadas en el CMS y las que se
 * muestran desde su sitio de origen. Se puede repetir: las que ya están no se tocan. No borra los archivos del CMS.
 *
 *   pnpm --filter @platform/cms images:adopt
 *
 * IMAGES_DRY_RUN=true solo cuenta las que faltan; IMAGES_LIMIT=20 lleva veinte como mucho.
 */
if (!imagesPublicUrl()) throw new Error('Defina IMAGES_PUBLIC_URL: el servicio de imágenes no está activado')
const payload = await getPayload({ config })
const system = { overrideAccess: true, context: { skipActivity: true } } as const
const folder = process.env.MEDIA_DIR || path.resolve(process.cwd(), 'media')

const { docs } = await payload.find({
  collection: 'media',
  ...system,
  depth: 0,
  pagination: false,
  where: { imageId: { exists: false } },
})
const wanted = docs.slice(0, Number(process.env.IMAGES_LIMIT) || docs.length)
console.log(`${docs.length} imágenes por llevar`)

async function original(filename: string | null | undefined, sourceUrl: string | null | undefined) {
  // Con dirección de origen, esa es la que ve el visitante: manda sobre el archivo del CMS.
  if (sourceUrl) {
    const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(60_000) })
    if (response.ok) return Buffer.from(await response.arrayBuffer())
  }
  return readFile(path.join(folder, path.basename(filename ?? '')))
}

let failed = 0
let moved = 0
for (const doc of process.env.IMAGES_DRY_RUN === 'true' ? [] : wanted) {
  try {
    const stored = await storeImage(await original(doc.filename, doc.sourceUrl))
    if (stored === 'unsupported' || !stored) throw new Error(stored ?? 'el servicio no respondió')
    await payload
      .update({
        collection: 'media',
        id: doc.id,
        ...system,
        data: { imageId: stored.id, variants: stored.variants, sourceUrl: null },
      })
      .catch(async error => {
        await removeImage(stored.id)
        throw error
      })
    if (++moved % 100 === 0) console.log(`${moved} de ${wanted.length}`)
  } catch (error) {
    failed++
    console.warn(`${doc.id} ${doc.filename}: ${error instanceof Error ? error.message : error}`)
  }
}
console.log(`${moved} llevadas`)
console.log(failed ? `${failed} no se pudieron llevar; repita la orden` : 'terminado')
process.exit(failed ? 1 : 0)
