import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type CollectionAfterReadHook,
  type CollectionBeforeChangeHook,
} from 'payload'
import { say } from '../../shared/i18n.ts'
import { errors } from '../../shared/errors.ts'
import { fitting, imagesPublicUrl, publishedVariants, urlNames, type ImageRecord } from '../../shared/images.ts'
import { removeImage, storeImage } from '../../shared/imageStore.ts'
import type { Media } from '../../payload-types.ts'

/** Un archivo nuevo va al servicio de imágenes; si no lo admite o no responde, la ficha no se guarda. */
export const storeUpload: CollectionBeforeChangeHook<Media> = async ({ data, req }) => {
  if (!req.file || !imagesPublicUrl()) return data
  const stored = await storeImage(req.file.data)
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
