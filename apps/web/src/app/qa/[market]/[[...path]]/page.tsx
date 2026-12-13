import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { cache } from 'react'
import { getCmsOrigin, readPublicPageV2 } from '../../../../adapters/public-page-v2'
import { QaPageView } from '../../../../features/qa-page/qa-page-view'
import type { Locale } from '../../../../i18n'
import { defaultSiteByLocale, sitesById } from '../../../../sites/registry'

type QaRouteParams = Promise<{ market: string; path?: string[] }>

// Same grammar as the CMS router (routing/pathname.ts): lowercase ASCII, digits, '.' and '-'.
const validSegment = /^[a-z0-9][a-z0-9.-]*$/

const getQaPage = cache((siteId: string, pathname: string) => readPublicPageV2(siteId, pathname))

function resolveMarketSite(market: string) {
  if (!Object.hasOwn(defaultSiteByLocale, market)) return null
  const siteId = defaultSiteByLocale[market as Locale]
  return sitesById[siteId] ?? null
}

function buildCanonicalPathname(segments: string[] | undefined): string | null {
  if (!segments || segments.length === 0) return '/'
  if (segments.some(segment => !validSegment.test(segment))) return null
  return `/${segments.join('/')}/`
}

async function resolveQaPage(paramsPromise: QaRouteParams) {
  await connection()
  if (process.env.ILLAPA_QA_PAGES !== 'true') {
    notFound()
  }

  const { market, path } = await paramsPromise
  const site = resolveMarketSite(market)
  if (!site) {
    notFound()
  }

  const pathname = buildCanonicalPathname(path)
  if (!pathname) {
    notFound()
  }

  const result = await getQaPage(site.id, pathname)
  if (result.status === 'absent') {
    notFound()
  }

  return { site, result }
}

export async function generateMetadata({
  params,
}: {
  params: QaRouteParams
}): Promise<Metadata> {
  const { result } = await resolveQaPage(params)
  if (result.status === 'failed') {
    return {
      title: 'Unavailable',
      robots: { index: false, follow: false },
    }
  }

  return {
    title: result.page.seo.title,
    description: result.page.seo.description,
    robots: { index: false, follow: false },
  }
}

export default async function QaPage({ params }: { params: QaRouteParams }) {
  const { site, result } = await resolveQaPage(params)
  if (result.status === 'failed') {
    throw new Error('Failed to load CMS QA page')
  }

  return <QaPageView page={result.page} locale={site.locale} cmsOrigin={getCmsOrigin()} />
}
