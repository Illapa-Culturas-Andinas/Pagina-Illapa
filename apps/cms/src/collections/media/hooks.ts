import path from 'node:path'
import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type CollectionAfterReadHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeOperationHook,
} from 'payload'
import { focusOf, imagePath } from '@platform/kernel/images'
import { say } from '../../shared/i18n.ts'
import { errors } from '../../shared/errors.ts'
import { fitting, imagesPublicUrl, publishedVariants, urlNames, type ImageRecord } from '../../shared/images.ts'
import { publishedImage, removeImage, storeImage } from '../../shared/imageStore.ts'
import type { Media } from '../../payload-types.ts'

type Edits = { crop?: { width?: unknown; height?: unknown }; focalPoint?: { x?: unknown; y?: unknown } }

/**
 * «Editar imagen» (recorte o punto de interés) trabaja sobre la foto entera, y Payload la buscaría en la carpeta del
 * CMS, donde ya no está: aquí se le entrega la del servicio, como si se subiera otra vez. El servicio hace después
 * los recortes de las plantillas.
 */
export const openStored: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  const id = 'id' in args ? args.id : undefined
  if (operation !== 'update' || req.file || !id || !imagesPublicUrl()) return args
  const edits = req.query?.uploadEdits as Edits | undefined
  const { focalX, focalY } = (args.data ?? {}) as Partial<Media>
  if (!edits && typeof focalX !== 'number' && typeof focalY !== 'number') return args
  const doc = await req.payload.findByID({ collection: 'media', id, depth: 0, disableErrors: true, req })
  const master = doc && publishedVariants(doc, 'es').at(-1)
  if (!master) return args

  // El panel manda siempre un recorte; si abarca la foto entera, recortar solo la volvería a comprimir.
  const { crop } = edits ?? {}
  const whole = !crop || (Number(crop.width) === 100 && Number(crop.height) === 100)
  if (edits && whole) req.query.uploadEdits = { focalPoint: edits.focalPoint }
  const before = focusOf(doc.focalX, doc.focalY)
  const after = focusOf(
    Number(edits?.focalPoint?.x ?? focalX ?? before.x),
    Number(edits?.focalPoint?.y ?? focalY ?? before.y),
  )
  if (whole && before.x === after.x && before.y === after.y) return args

  const image = await publishedImage(imagePath('es', '', doc.imageId!, master.width), AbortSignal.timeout(10_000))
  if (!image.ok) throw new APIError(say(req, errors.imagesDown), 503)
  const data = Buffer.from(await image.arrayBuffer())
  const name = `${path.parse(doc.filename ?? doc.imageId!).name}.webp`
  req.file = { name, data, mimetype: 'image/webp', size: data.length }
  return { ...args, overwriteExistingFiles: name === doc.filename }
}

/** Un archivo nuevo va al servicio de imágenes; si no lo admite o no responde, la ficha no se guarda. */
export const storeUpload: CollectionBeforeChangeHook<Media> = async ({ data, req }) => {
  if (!req.file || !imagesPublicUrl()) return data
  const stored = await storeImage(req.file.data, focusOf(data.focalX, data.focalY))
  if (stored === 'unsupported') throw new APIError(say(req, errors.imageUnsupported), 400)
  if (!stored) throw new APIError(say(req, errors.imagesDown), 503)
  return { ...data, imageId: stored.id, variants: stored.variants }
}

/** El nombre de la dirección de cada mercado, en cuanto hay de dónde sacarlo. */
export const nameAddresses: CollectionBeforeChangeHook<Media> = ({ data, originalDoc }) => ({
  ...data,
  urlNames: urlNames(
    { ...originalDoc?.urlNames, ...data.urlNames },
    { ...originalDoc?.altTranslations, ...data.altTranslations },
  ),
})

/** Lo que el panel muestra (lista, ficha y selector) sale del servicio de imágenes y no del CMS. */
export const publishAddresses: CollectionAfterReadHook<Media> = ({ doc }) => {
  const variants = publishedVariants(doc, 'es')
  if (!variants.length) return doc
  const size = (width: number) => {
    const { url, ...rest } = fitting(variants, width)!
    return { url, width: rest.width, height: rest.height, filesize: rest.bytes, mimeType: 'image/webp' }
  }
  const card = size(720)
  return {
    ...doc,
    url: variants.at(-1)!.url,
    thumbnailURL: card.url,
    sizes: { card: { ...doc.sizes?.card, ...card }, large: { ...doc.sizes?.large, ...size(1920) } },
  }
}

/** Un archivo que nadie usa ocupa sitio, pero no estorba: si el servicio no responde, se anota y se sigue. */
async function remove(image: ImageRecord | undefined, warn: (message: string) => void) {
  if (image?.imageId && !(await removeImage(image.imageId))) warn(`imagen sin borrar del servicio: ${image.imageId}`)
}

export const replaceStored: CollectionAfterChangeHook<Media> = async ({ doc, previousDoc, req }) => {
  if (previousDoc?.imageId !== doc.imageId) await remove(previousDoc, message => req.payload.logger.warn(message))
  return doc
}

export const removeStored: CollectionAfterDeleteHook<Media> = async ({ doc, req }) => {
  await remove(doc, message => req.payload.logger.warn(message))
  return doc
}
