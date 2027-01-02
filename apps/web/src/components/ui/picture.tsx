import type { Image } from '@platform/contracts/content'
import { imageSrc } from '../../lib/image'

/** Hueco de una tarjeta: es lo que ocupan casi todas las imágenes. */
const card = '(width >= 40rem) 50vw, 100vw'
/** Hueco de un logotipo: su alto es fijo y nunca pasa de este ancho. */
export const logoSizes = '15rem'

/** El punto de interés va en una clase, de 25 en 25: la política de seguridad de la web no admite estilos sueltos. */
const focusClass = ({ focus }: Image) =>
  focus && `focus-x-${Math.round(focus.x / 25) * 25} focus-y-${Math.round(focus.y / 25) * 25}`

const srcSet = (variants: Image['variants']) => variants?.map(({ url, width }) => `${url} ${width}w`).join(', ')

/** Imagen del CMS con dimensiones reservadas (sin saltos de maquetación). `priority`
 * es solo para la imagen principal de la página: el resto se carga de forma diferida.
 * `sizes` es el ancho que ocupa cuando no es ni la principal ni una tarjeta: con él el navegador elige la
 * versión justa. Si en el móvil el hueco tiene otra forma, allí se pide el otro recorte o la otra foto. */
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
  const { small } = image
  const picture = (
    // eslint-disable-next-line @next/next/no-img-element -- el CMS ya entrega variantes WebP dimensionadas
    <img
      className={[className, focusClass(image)].filter(Boolean).join(' ') || undefined}
      src={imageSrc(image)}
      {...(image.variants && {
        srcSet: srcSet(image.variants),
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
  if (!small) return picture
  return (
    <picture>
      <source
        media="(max-width: 39.99rem)"
        srcSet={srcSet(small.variants) ?? imageSrc(small)}
        sizes={small.variants && '100vw'}
        width={small.width || undefined}
        height={small.height || undefined}
      />
      {picture}
    </picture>
  )
}
