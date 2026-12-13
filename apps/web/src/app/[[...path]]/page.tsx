import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { Notice } from '../../components/notice'
import { PageView } from '../../components/page-view'
import { CmsUnavailable, getPage, getSite, imageSrc } from '../../lib/cms'
import { messagesFor } from '../../lib/messages'
import { resolveRoute } from '../../lib/sites'

type Props = { params: Promise<{ path?: string[] }> }
// Hasta aprobar dominios e indexación, toda la web se sirve con noindex.
const indexable = process.env.SITE_INDEXABLE === 'true'

async function load(props: Props) {
  const { market, path } = resolveRoute((await props.params).path)
  try {
    const [page, site] = await Promise.all([getPage(market.siteId, path), getSite(market.siteId)])
    return { market, page, site, unavailable: false }
  } catch (error) {
    if (!(error instanceof CmsUnavailable)) throw error
    return { market, page: null, site: null, unavailable: true }
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page, site, market } = await load(props)
  if (!page) return { title: messagesFor(market.locale).notFound, robots: { index: false } }
  return {
    title: page.path === '/' ? page.seo.title : `${page.seo.title} | ${site?.name.split(' · ')[0] ?? 'Illapa'}`,
    description: page.seo.description,
    robots: { index: indexable && !page.seo.noindex, follow: indexable },
    openGraph: { title: page.seo.title, description: page.seo.description, images: page.image ? [imageSrc(page.image)] : undefined, locale: market.locale },
  }
}

export default async function Page(props: Props) {
  const { page, site, market, unavailable } = await load(props)
  const text = messagesFor(market.locale)
  if (unavailable) return <Notice title={text.unavailable} text={text.unavailableText} />
  if (!page) notFound() // responde 404; el aviso lo pinta not-found.tsx
  return <PageView page={page} site={site} market={market} />
}
