import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { Notice } from '../../components/ui/notice'
import { PageView } from '../../components/page/page-view'
import { CmsUnavailable, getPage, getSite } from '../../lib/cms'
import { imageSrc } from '../../lib/image'
import { messagesFor } from '../../lib/messages'
import { marketOf, pathOf } from '../../lib/site'
import { jsonLd, structuredData } from '../../lib/structured-data'

type Props = { params: Promise<{ path?: string[] }> }
// Hasta aprobar dominios e indexación, toda la web se sirve con noindex.
const indexable = process.env.SITE_INDEXABLE === 'true'

async function load(props: Props) {
  try {
    const [found, site] = await Promise.all([getPage(pathOf((await props.params).path)), getSite()])
    return {
      site,
      market: marketOf(site),
      page: found && 'page' in found ? found.page : null,
      redirect: found && 'redirect' in found ? found.redirect : null,
      unavailable: false,
    }
  } catch (error) {
    if (!(error instanceof CmsUnavailable)) throw error
    return { site: null, market: marketOf(null), page: null, redirect: null, unavailable: true }
  }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page, site, market } = await load(props)
  if (!page) return { title: messagesFor(market.locale).notFound, robots: { index: false } }
  return {
    title: page.path === '/' || !site ? page.seo.title : `${page.seo.title} | ${site.legalName ?? site.name}`,
    description: page.seo.description,
    robots: { index: indexable && !page.seo.noindex, follow: indexable },
    // Canónica propia y la misma página en los otros idiomas (hreflang).
    alternates: {
      canonical: page.url,
      languages: Object.fromEntries([
        [market.locale, page.url],
        ...page.alternates.map(other => [other.locale, other.url]),
      ]),
    },
    openGraph: {
      title: page.seo.title,
      description: page.seo.description,
      url: page.url,
      images: page.image ? [imageSrc(page.image)] : undefined,
      locale: market.locale,
      type: page.template === 'blog' ? 'article' : 'website',
    },
  }
}

export default async function Page(props: Props) {
  const { page, site, market, redirect, unavailable } = await load(props)
  const text = messagesFor(market.locale)
  if (unavailable) return <Notice title={text.unavailable} text={text.unavailableText} />
  if (redirect) permanentRedirect(redirect) // la página cambió de ruta
  if (!page) notFound() // responde 404; el aviso lo pinta not-found.tsx
  return (
    <>
      {structuredData(page, site, url => imageSrc({ url, alt: '', width: 0, height: 0 })).map((thing, index) => (
        <script key={index} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(thing) }} />
      ))}
      <PageView page={page} site={site} market={market} />
    </>
  )
}
