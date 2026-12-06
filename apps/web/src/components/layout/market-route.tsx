import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { readMarketRoute } from '../../adapters/public-market-route'
import type { Locale } from '../../i18n'
import { marketPath } from '../../sites/market-path'
import { getMarketSite } from '../../sites/registry'

export type MarketRouteProps = { params: Promise<{ path: string[] }> }
const getRoute = cache(async (locale: Locale, pathname: string) => {
  const site = getMarketSite(locale)
  if (!marketPath(site, pathname)) return null
  return readMarketRoute(site.id, pathname)
})

export function marketRoute(locale: Locale) {
  const resolve = async ({ params }: MarketRouteProps) => {
    const { path } = await params
    return getRoute(locale, '/' + path.join('/') + '/')
  }
  return {
    async generateMetadata(props: MarketRouteProps): Promise<Metadata> {
      const data = await resolve(props)
      if (!data) notFound()
      return data.kind === 'category'
        ? { title: data.title, description: data.description }
        : { title: data.seo.title, description: data.seo.description }
    },
    async Page(props: MarketRouteProps) {
      const data = await resolve(props)
      if (!data) notFound()
      const description = data.kind === 'category' ? data.description : data.summary
      return <main>
        <h1>{data.title}</h1>
        {description && <p>{description}</p>}
      </main>
    },
  }
}
