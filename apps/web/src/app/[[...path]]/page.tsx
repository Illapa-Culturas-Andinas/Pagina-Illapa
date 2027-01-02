import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { PageView } from '../../components/page/page-view'
import { kindOf } from '../../components/page/layout'
import { Notice } from '../../components/ui/notice'
import { CmsUnavailable, getPage, getSite } from '../../lib/cms'
import { imageSrc } from '../../lib/image'
import { messagesFor } from '../../lib/messages'
import { shareImage } from '../../lib/share-image'
import { marketOf, pathOf } from '../../lib/site'
import { jsonLd, structuredData } from '../../lib/structured-data'

type Props = { params: Promise<{ path?: string[] }>; searchParams: Promise<{ page?: string | string[] }> }
// Hasta aprobar dominios e indexación, toda la web se sirve con noindex.
const indexable = process.env.SITE_INDEXABLE === 'true'
/** Idioma que se ofrece a quien no habla ninguno de los del sitio (`hreflang="x-default"`). */
const defaultLocale = 'en'

async function load(props: Props) {
  try {
    const [{ path }, { page: listingPage }] = await Promise.all([props.params, props.searchParams])
    const number = Math.max(1, Math.trunc(Number(Array.isArray(listingPage) ? listingPage[0] : listingPage)) || 1)
    const [found, site] = await Promise.all([getPage(pathOf(path), number), getSite()])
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
  // La misma página en cada idioma (hreflang), cada una en su dominio, y la de quien no habla ninguno.
  const languages = Object.fromEntries([
    [market.locale, page.url],
    ...page.alternates.map(other => [other.locale, other.url]),
  ])
  const fallback = languages[defaultLocale] ?? page.url
  const image = shareImage(page)
  return {
    title:
      page.path === '/' || page.seo.ownTitle || !site
        ? page.seo.title
        : `${page.seo.title} | ${site.legalName ?? site.name}`,
    description: page.seo.description,
    robots: { index: indexable && !page.seo.noindex, follow: indexable },
    authors: page.author ? [{ name: page.author.name }] : undefined,
    alternates: { canonical: page.url, languages: { ...languages, 'x-default': fallback } },
    openGraph: {
      title: page.seo.title,
      description: page.seo.description,
      url: page.url,
      images: image ? [imageSrc(image)] : undefined,
      locale: market.locale,
      type: kindOf(page.template) === 'article' ? 'article' : 'website',
      ...(kindOf(page.template) === 'article'
        ? { publishedTime: page.publishedAt, modifiedTime: page.reviewedAt ?? page.updatedAt }
        : {}),
    },
    twitter: { card: image ? 'summary_large_image' : 'summary' },
  }
}

export default async function Page(props: Props) {
  const { page, site, market, redirect, unavailable } = await load(props)
  const text = messagesFor(market.locale)
  if (unavailable) return <Notice title={text.unavailable} text={text.unavailableText} />
  if (redirect) permanentRedirect(redirect) // la página cambió de ruta, quizá a otro dominio
  if (!page) notFound() // responde 404; el aviso lo pinta not-found.tsx
  return (
    <>
      {structuredData(page, site, url => imageSrc({ url })).map((thing, index) => (
        <script key={index} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(thing) }} />
      ))}
      <PageView page={page} site={site} market={market} />
    </>
  )
}
