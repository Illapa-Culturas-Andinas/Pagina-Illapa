import type { PublicSite } from '../../../../../packages/contracts/content.ts'
import { hasIcon, Icon } from '../ui/icon'

/** Redes sociales del sitio, con su icono; el nombre de la red es su texto accesible. */
export function SocialLinks({ social, label }: { social: PublicSite['social']; label: string }) {
  if (!social.length) return null
  return (
    <ul className="social-links" aria-label={label}>
      {social.map(item => (
        <li key={item.network}>
          <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={item.network}>
            {hasIcon(item.network) ? <Icon name={item.network} /> : item.network}
          </a>
        </li>
      ))}
    </ul>
  )
}
