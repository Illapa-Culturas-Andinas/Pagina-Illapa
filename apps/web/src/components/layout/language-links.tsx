'use client'
import { useEffect, useRef } from 'react'
import type { PublicSite } from '../../../../../packages/contracts/content.ts'

const names = { en: 'English', es: 'Español', pt: 'Português' } as const

/**
 * Enlaces a los otros mercados. Por defecto llevan a su portada; si la página actual existe
 * en ese idioma (lo declara su `hreflang`), el enlace pasa a llevar a esa misma página.
 */
export function LanguageLinks({
  markets,
  current,
  label,
}: {
  markets: PublicSite['markets']
  current: string
  label: string
}) {
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    for (const link of list.current?.querySelectorAll<HTMLAnchorElement>('a[hreflang]') ?? []) {
      const same = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${link.hreflang}"]`)
      if (same?.href) link.href = same.href
    }
  }, [])
  return (
    <ul ref={list} className="site-nav__languages" aria-label={label}>
      {markets.map(market => (
        <li key={market.siteId}>
          <a
            href={market.url}
            lang={market.locale}
            hrefLang={market.locale}
            title={names[market.locale] ?? market.name}
            {...(market.siteId === current ? { 'aria-current': 'true' as const } : {})}
          >
            {market.locale}
          </a>
        </li>
      ))}
    </ul>
  )
}
