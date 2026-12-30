import type { Image } from '@platform/contracts/content'
import { imageSrc } from '../../lib/image'

/** Hueco de una tarjeta: es lo que ocupan casi todas las imágenes. */
const card = '(width >= 40rem) 50vw, 100vw'
/** Hueco de un logotipo: su alto es fijo y nunca pasa de este ancho. */
export const logoSizes = '15rem'

/** Imagen del CMS con dimensiones reservadas (sin saltos de maquetación). `priority`
 * es solo para la imagen principal de la página: el resto se carga de forma diferida.
 * `sizes` es el ancho que ocupa cuando no es ni la principal ni una tarjeta: con él el navegador elige la
 * versión justa. */
export function Picture({
  image,
  priority = false,
  sizes = priority ? '100vw' : `auto, ${card}`,
  className,
}: {
  image: Image
  priority?: boolean
  sizes?: string
  className?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- el CMS ya entrega variantes WebP dimensionadas
    <img
      className={className}
      src={imageSrc(image)}
      {...(image.variants && {
        srcSet: image.variants.map(({ url, width }) => `${url} ${width}w`).join(', '),
        // `auto`: el navegador que sabe hacerlo mide el hueco real; los demás usan lo que sigue.
        sizes,
      })}
      alt={image.alt}
      title={image.title}
      width={image.width || undefined}
      height={image.height || undefined}
      {...(priority ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
      decoding="async"
    />
  )
}
