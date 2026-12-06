
import Link from 'next/link'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { normalizePublicPathname } from '../../../../../packages/contracts/public-pathname-v1'
import { isListingCursorV2 } from '../../../../../packages/contracts/public-navigation-v2'
import { readMarketListing, readMarketRoute } from '../../adapters/public-market-route'
import { getCmsOrigin, resolveCmsAssetUrl } from '../../adapters/public-page-v2'
import { InternalLink } from '../../features/qa-page/components/internal-link'
import { PublicComposition } from '../../features/qa-page/public-composition'
import styles from '../../features/qa-page/qa-page.module.css'
import type { Locale } from '../../i18n'
import { marketPath } from '../../sites/market-path'
import { getMarketSite } from '../../sites/registry'

export type MarketRouteProps = { params: Promise<{ path: string[] }>; searchParams?: Promise<{ cursor?: string | string[] }> }
const getRoute = cache(async (locale: Locale, pathname: string) => {
  const site = getMarketSite(locale)
  if (!marketPath(site, pathname)) return null
  const canonical = normalizePublicPathname(pathname)
  if (canonical === pathname) return readMarketRoute(site.id, pathname)
  // An alias redirects only to a route this same site publishes right now: an absent
  // or withdrawn target is a 404, never a permanent redirect to nothing.
  const href = canonical && marketPath(site, canonical)
  if (!href || !await readMarketRoute(site.id, canonical)) return null
  permanentRedirect(href)
})

const labels = {
  en: { listing: 'Pages in this category', next: 'Next page', empty: 'No published pages.' },
  es: { listing: 'Páginas de esta categoría', next: 'Página siguiente', empty: 'Aún no hay páginas publicadas.' },
  pt: { listing: 'Páginas desta categoria', next: 'Próxima página', empty: 'Ainda não há páginas publicadas.' },
}

export function marketRoute(locale: Locale) {
  const site = getMarketSite(locale)
  const resolve = async ({ params }: MarketRouteProps) => {
    const { path } = await params
    return getRoute(locale, '/' + path.join('/') + '/')
  }
  return {
    async generateMetadata(props: MarketRouteProps): Promise<Metadata> {
      const data = await resolve(props)
      if (!data) notFound()
      return { title: data.seo.title, description: data.seo.description }
    },
    async Page(props: MarketRouteProps) {
      const data = await resolve(props)
      if (!data) notFound()
      const context = { locale, cmsOrigin: getCmsOrigin(), href: (path: string) => marketPath(site, path) }
      let listing = null
      if (data.kind === 'category') {
        const cursor = (await props.searchParams)?.cursor
        if (cursor !== undefined && !isListingCursorV2(cursor)) notFound()
        listing = await readMarketListing(site.id, data.listing.category, cursor)
        if (!listing) notFound()
      }
      const href = context.href(data.pathname)
      const copy = labels[locale]
      return <main className={styles.main}>
        <article className={styles.article}>
          <header className={styles.header}>
            <h1>{data.title}</h1>
            {data.summary && <p className={styles.summary}>{data.summary}</p>}
          </header>
          <PublicComposition page={data} context={context} />
          {listing && <section className={styles.section}>
            <h2>{copy.listing}</h2>
            {listing.items.length ? <ul className={styles.linksList}>
              {listing.items.map(item => {
                const image = item.image && resolveCmsAssetUrl(item.image.urls.card, context.cmsOrigin)
                return <li key={item.pathname}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- Governed media must check authorization on every request. */}
                  {image && <img src={image} alt={item.image?.alt ?? ''} loading="lazy" />}
                  <InternalLink pathname={item.pathname} context={context}>{item.title}</InternalLink>
                  <p>{item.summary}</p>
                </li>
              })}
            </ul> : <p>{copy.empty}</p>}
            {listing.nextCursor && href && <Link href={{ pathname: href, query: { cursor: listing.nextCursor } }}>{copy.next}</Link>}
          </section>}
        </article>
      </main>
    },
  }
}
