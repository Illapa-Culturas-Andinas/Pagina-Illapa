'use client'
import { useEffect, useRef } from 'react'
import type { PublicSite } from '../../../../packages/contracts/content.ts'

/**
 * Enlaces a los otros mercados. Por defecto llevan a su portada; si la página actual existe
 * en ese idioma (lo declara su `hreflang`), el enlace pasa a llevar a esa misma página.
 */
export function LanguageLinks({ markets, current, label }: { markets: PublicSite['markets']; current: string; label: string }) {
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    for (const link of list.current?.querySelectorAll<HTMLAnchorElement>('a[hreflang]') ?? []) {
      const same = document.querySelector<HTMLLinkElement>(`link[rel="alternate"][hreflang="${link.hreflang}"]`)
      if (same?.href) link.href = same.href
    }
  }, [])
  const names = { en: 'English', es: 'Español', pt: 'Português' } as const
  return <ul ref={list} className="site-nav__languages" aria-label={label}>{markets.map(market => <li key={market.siteId}>
    <a href={market.url} lang={market.locale} hrefLang={market.locale} {...(market.siteId === current ? { 'aria-current': 'true' as const } : {})}>{names[market.locale] ?? market.name}</a>
  </li>)}</ul>
}
