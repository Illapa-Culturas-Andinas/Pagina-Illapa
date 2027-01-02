import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload } from 'payload'
import config from '../src/payload.config.ts'
import { focusOf } from '@platform/kernel/images'
import { imagesPublicUrl, publishedVariants } from '../src/shared/images.ts'
import { removeImage, storeImage } from '../src/shared/imageStore.ts'

/**
 * Lleva al servicio de imágenes las que ya estaban en la biblioteca: las guardadas en el CMS y las que se
 * muestran desde su sitio de origen. También rehace las que llegaron al servicio antes de que hubiera recortes. Se puede repetir: las que ya están no se tocan. No borra los archivos del CMS.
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
  select: { filename: true, sourceUrl: true, imageId: true, variants: true, focalX: true, focalY: true },
})
/** Sin los recortes de las plantillas: aún no está en el servicio, o llegó antes de que los hiciera. */
const pending = docs.filter(
  ({ imageId, variants }) =>
    !imageId || !Array.isArray(variants) || !variants.some(item => Object(item).frame !== undefined),
)
const wanted = pending.slice(0, Number(process.env.IMAGES_LIMIT) || pending.length)
console.log(`${pending.length} imágenes por llevar`)

async function original({ filename, sourceUrl, ...image }: (typeof docs)[number]) {
  // La que ya está en el servicio solo existe allí: se parte de su versión mayor.
  const published = publishedVariants(image, 'es').at(-1)
  if (published) {
    const response = await fetch(published.url, { signal: AbortSignal.timeout(60_000) })
    if (!response.ok) throw new Error(`el servicio respondió ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }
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
    const stored = await storeImage(await original(doc), focusOf(doc.focalX, doc.focalY))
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
