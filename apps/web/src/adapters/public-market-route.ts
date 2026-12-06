import { isTermSlug } from '../../../../packages/contracts/public-catalog-v1.ts'
import { PublicV1Client, PublicV1HttpError } from '../../../../packages/contracts/public-v1.client.ts'
import { getCmsOrigin, readPublicPageV2 } from './public-page-v2'

const unavailable = () => new Error('Published content unavailable')

export async function readMarketRoute(siteId: string, pathname: string) {
  const origin = getCmsOrigin()
  if (!origin) throw unavailable()
  const page = await readPublicPageV2(siteId, pathname)
  if (page.status === 'published') return page.page
  if (page.status === 'failed') throw unavailable()

  const client = new PublicV1Client(origin)
  try {
    const legacy = await client.getContent({ siteId, pathname })
    return { kind: 'page' as const, ...legacy }
  } catch (error) {
    if (!(error instanceof PublicV1HttpError) || error.status !== 404) throw unavailable()
  }

  const slug = pathname.split('/').at(-2)
  if (!isTermSlug(slug)) return null
  try {
    const term = await client.getTerm({ siteId, model: 'categories', slug })
    const canonical = '/' + [...term.ancestors.map(parent => parent.slug), term.slug].join('/') + '/'
    return canonical === pathname ? { kind: 'category' as const, ...term } : null
  } catch (error) {
    if (error instanceof PublicV1HttpError && error.status === 404) return null
    throw unavailable()
  }
}
