import type { Image } from '../../../../../packages/contracts/content.ts'
import { imageSrc } from '../../lib/image'

/** Imagen del CMS con dimensiones reservadas (sin saltos de maquetación). `priority`
 * es solo para la imagen principal de la página: el resto se carga de forma diferida. */
export function Picture({
  image,
  priority = false,
  className,
}: {
  image: Image
  priority?: boolean
  className?: string
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- el CMS ya entrega variantes WebP dimensionadas
    <img
      className={className}
      src={imageSrc(image)}
      alt={image.alt}
      width={image.width || undefined}
      height={image.height || undefined}
      {...(priority ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })}
      decoding="async"
    />
  )
}
