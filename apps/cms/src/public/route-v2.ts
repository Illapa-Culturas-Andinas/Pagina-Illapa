
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { isPublicRouteV2, type PublicRouteV2 } from '../../../../packages/contracts/public-navigation-v2.ts'
import type { PublicPageV2 } from '../../../../packages/contracts/public-page-v2.ts'
import { categoriesForPath } from './categories-v2'
import { activeSite } from './evidence'
import { optionalString } from './projections'
import { PublicReadError } from './query'
import { publicSnapshot } from './snapshot'
import { projectRoute } from './v1'
import { pageV2Variant } from './v2'

export function readPublicRouteV2(payload: Payload, siteId: string, pathname: string): Promise<PublicRouteV2> {
  return publicSnapshot(payload, async ctx => {
    let page: PublicPageV2 | undefined
    let landing = false
    try {
      page = await projectRoute(ctx, siteId, pathname, false, {
        ...pageV2Variant,
        build(data, input) {
          landing = data.pageKind === 'category-landing'
          return pageV2Variant.build(data, input)
        },
      }) as PublicPageV2
    } catch (error) {
      if (!(error instanceof PublicReadError) || error.status !== 404 || pathname === '/') throw error
    }

    const site = pathname !== '/' ? (await activeSite(ctx, siteId)).id : undefined
    const categories = site === undefined ? [] : await categoriesForPath(ctx, site, pathname)
    const category = categories.find(item => item.pathname === pathname)
    const crumbs = categories.map(({ pathname, term }) => ({ pathname, title: term.title }))
    const breadcrumbs = [...new Map([...crumbs, ...(page?.breadcrumbs ?? [])].map(crumb => [crumb.pathname, crumb])).values()]
      .sort((a, b) => a.pathname.length - b.pathname.length)

    let result: PublicRouteV2
    if (page && !landing) {
      result = { ...page, breadcrumbs }
    } else {
      if (!category) throw new PublicReadError(404)
      if (!page) {
        // A missing representation of a published content claim must not turn
        // into a synthetic category page at the same route.
        await ctx.checkBudget()
        const { rows } = await ctx.db.execute(sql`
          SELECT 1 FROM route_claims WHERE site_id=${site} AND pathname=${pathname} AND state='published'`)
        if (rows.length) throw new PublicReadError(404)
      }
      const { title, data } = category.term
      const summary = optionalString(data.description) ?? ''
      result = { schemaVersion: 2, kind: 'category', siteId, pathname, breadcrumbs,
        title: page?.title ?? title, summary: page?.summary ?? summary,
        seo: page?.seo ?? { title, description: summary, indexIntent: data.indexIntent === 'index' ? 'index' : 'noindex' },
        components: page?.components ?? [], listing: { category: pathname } }
    }
    if (!isPublicRouteV2(result)) throw new PublicReadError(503)
    return result
  })
}
