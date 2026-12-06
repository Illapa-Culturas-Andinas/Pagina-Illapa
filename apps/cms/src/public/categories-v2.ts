
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { categoryCountLimit, isPublicCategoriesV2, type PublicCategoryV2 } from '../../../../packages/contracts/public-navigation-v2.ts'
import { categoryPathname } from '../routing/derive'
import { activeSite } from './evidence'
import { id } from './projections'
import { PublicReadError } from './query'
import { publicSnapshot, type PublicContext } from './snapshot'
import { readClaimedTerms, termClaims } from './term'

type Term = Awaited<ReturnType<typeof readClaimedTerms>>[number]
type Category = { term: Term; parent: string | null; pathname: string; sortOrder: number }

/** Use the published parent relations, including when the working draft has moved. */
async function publishedCategories(ctx: PublicContext, site: number, prefixes?: readonly string[]) {
  const slugs = prefixes?.map(path => path.split('/').at(-2)!).filter(Boolean)
  if (slugs?.length === 0) return []
  const claims = await termClaims(ctx, site, 'categories', slugs
    ? sql`AND c.slug IN (${sql.join(slugs.map(slug => sql`${slug}`), sql`,`)})`
    : sql``, sql`LIMIT ${categoryCountLimit + 1}`)
  if (claims.length > categoryCountLimit) throw new PublicReadError(503)
  const terms = await readClaimedTerms(ctx, site, 'categories', claims)
  const nodes = new Map(terms.map(term => [term.document, { id: term.document, slug: term.slug, parent: id(term.data.parent) }]))
  return terms.flatMap((term): Category[] => {
    const parent = id(term.data.parent)
    try {
      return [{ term, parent, pathname: categoryPathname(term.document, nodes), sortOrder: Number(term.data.sortOrder ?? 0) }]
    } catch (error) {
      // An unpublished ancestor cannot yield a public canonical path.
      if (error instanceof Error && 'code' in error && error.code === 'missing-category') return []
      throw new PublicReadError(503)
    }
  })
}

export async function categoriesForPath(ctx: PublicContext, site: number, pathname: string) {
  const parts = pathname.split('/').filter(Boolean)
  const prefixes = parts.map((_, index) => '/' + parts.slice(0, index + 1).join('/') + '/')
  const categories = new Map((await publishedCategories(ctx, site, prefixes)).map(category => [category.pathname, category]))
  return prefixes.flatMap(path => categories.get(path) ?? [])
}

export function readPublicCategoriesV2(payload: Payload, siteId: string) {
  return publicSnapshot(payload, async ctx => {
    const { id: site } = await activeSite(ctx, siteId)
    const categories = await publishedCategories(ctx, site)
    const roots: PublicCategoryV2[] = []
    const byId = new Map<string, PublicCategoryV2>(categories.map(({ term, pathname }) =>
      [term.document, { pathname, title: term.title, children: [] }]))
    for (const category of categories.sort((a, b) => a.sortOrder - b.sortOrder || (a.pathname < b.pathname ? -1 : 1))) {
      const children = category.parent === null ? roots : byId.get(category.parent)!.children
      children.push(byId.get(category.term.document)!)
    }
    const result = { schemaVersion: 2, siteId, categories: roots } as const
    if (!isPublicCategoriesV2(result)) throw new PublicReadError(503)
    return result
  })
}
