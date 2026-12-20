import type { Link } from '../../../../../packages/contracts/content.ts'
import { isExternal } from '../../lib/site'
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
    <a className={`button button--${variant} ${className}`.trim()} href={link.url} {...externalProps(link.url)}>
      {link.label}
      {arrow && <Icon name="arrow" />}
    </a>
  )
}
