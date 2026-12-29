'use client'
import { Icon } from '../nav/Icon'
import { useChooseSite, type SiteOption } from '../site/useChooseSite'

/** Un botón por sitio para empezar a trabajar en él. */
export function SiteCards({ sites }: { sites: (SiteOption & { url: string })[] }) {
  const chooseSite = useChooseSite()
  return (
    <ul className="cms-home__create">
      {sites.map(site => (
        <li key={site.id}>
          {/* Se recarga para que la cabecera, el menú y los listados pasen a la vez al sitio elegido. */}
          <button type="button" onClick={() => void chooseSite(site).then(() => window.location.reload())}>
            <Icon name="site" />
            <span>
              {site.name}
              <small>{site.url.replace(/^https?:\/\//, '')}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
