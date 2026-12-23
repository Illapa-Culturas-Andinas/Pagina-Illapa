import type { Link } from '@platform/contracts/content'
import { hrefOf, isExternal } from '../../lib/site'
import { Icon } from './icon'

/** Atributos de un enlace que sale del sitio: pestaña nueva y sin referencia. */
export const externalProps = (url: string) => (isExternal(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {})

type Variant = 'solid' | 'green' | 'outline' | 'ghost' | 'light'

/** Enlace con aspecto de botón. */
export function Action({
  link,
  variant = 'solid',
  arrow = false,
  className = '',
}: {
  link: Link
  variant?: Variant
  arrow?: boolean
  className?: string
}) {
  return (
    <a className={`button button--${variant} ${className}`.trim()} href={hrefOf(link.url)} {...externalProps(link.url)}>
      {link.label}
      {arrow && <Icon name="arrow" />}
    </a>
  )
}
