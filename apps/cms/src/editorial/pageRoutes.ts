import { sql } from '@payloadcms/db-postgres'
import { APIError } from 'payload'
import type { lockAuthority } from './authority.ts'
import { validateComponents } from './components.ts'
import { categoryChain, categoryPathname, maxCategoryDepth, normalizeSegment, pagePathname, RouteDerivationError, type CategoryNode } from '../routing/derive.ts'
import { isBuiltinProfile, isPageKind, type BuiltinProfileId } from '../profiles/model.ts'

/** ADR-007 §2.3–2.5 inside the existing editorial command and transaction.
 * Category slugs come from taxonomy_slug_claims and the hierarchy from
 * content_links, the same evidence the workflow already maintains:
 * - 'draft': the latest saved category data (preview of the future route);
 * - 'published': only published slugs and parents (the route that is published).
 * The pathname is derived by the server; editors never type it for new pages. */

type DB = Awaited<ReturnType<typeof lockAuthority>>
export type RouteMode = 'draft' | 'published'

const positiveId = (value: unknown): string | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value)
    : typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : null

export async function categoryMap(db: DB, site: number, mode: RouteMode): Promise<Map<string, CategoryNode>> {
  const claims = await db.execute<{ document_id: string; slug: string; published: boolean }>(sql`
    SELECT document_id, slug, published FROM taxonomy_slug_claims WHERE collection = 'categories' AND site_id = ${site}`)
  const slugs = new Map<string, string>()
  for (const row of claims.rows) {
    if (mode === 'published' && !row.published) continue
    // In draft mode a newer unpublished claim wins over the published one.
    if (mode === 'draft' && slugs.has(row.document_id) && row.published) continue
    slugs.set(row.document_id, row.slug)
  }
  const parents = await db.execute<{ document_id: string; target_id: string }>(sql`
    SELECT document_id, target_id FROM content_links WHERE collection = 'categories' AND target_collection = 'categories'
      AND field_path = 'parent' AND slot = ${mode}`)
  const parentOf = new Map(parents.rows.map(row => [row.document_id, row.target_id]))
  return new Map([...slugs].map(([id, slug]) => [id, { id, slug, parent: parentOf.get(id) ?? null }]))
}

function routeError(error: unknown, status: 400 | 409): never {
  if (error instanceof RouteDerivationError) {
    const message = error.code === 'missing-category'
      ? (status === 409 ? 'La categoría principal o una categoría superior todavía no está publicada.' : 'La categoría principal no existe en este sitio.')
      : error.message
    throw new APIError(message, status)
  }
  if (error instanceof APIError) throw error
  // normalizePathname reports reserved or malformed routes as plain errors.
  if (error instanceof Error) throw new APIError(error.message, 400)
  throw error
}

/** Derives the canonical route of a page and normalizes its slug in place.
 * Rejects routes that coincide with a category route of the same site. */
export async function derivePageRoute(db: DB, site: number, content: Record<string, unknown>, mode: RouteMode): Promise<string> {
  const status = mode === 'published' ? 409 : 400
  const categories = await categoryMap(db, site, mode)
  try {
    if (content.pageKind === 'home') {
      if (content.primaryCategory != null) throw new RouteDerivationError('home-with-category', 'La portada no puede pertenecer a una categoría.')
      return '/'
    }
    const slug = normalizeSegment(typeof content.slug === 'string' && content.slug.trim() ? content.slug : content.title)
    content.slug = slug
    const primary = positiveId(content.primaryCategory)
    if (content.primaryCategory != null && !primary) throw new APIError('Categoría principal no válida.', 400)
    const profile = isPageKind(content.pageKind) ? content.pageKind : 'generic'
    const pathname = pagePathname({ profile, slug, primaryCategory: primary }, categories)
    for (const node of categories.values()) {
      // A category landing page occupies exactly the route of its own category.
      if (profile === 'category-landing' && node.id === primary) continue
      let categoryPath: string
      try { categoryPath = categoryPathname(node.id, categories) } catch { continue }
      if (categoryPath === pathname) throw new APIError(`La ruta ${pathname} pertenece a una categoría de este sitio. Cambie el slug de la página.`, 409)
    }
    return pathname
  } catch (error) { return routeError(error, status) }
}

/** A category may have at most `maxCategoryDepth` levels including itself. */
export async function assertCategoryDepth(db: DB, site: number, parent: unknown) {
  const id = positiveId(parent)
  if (!id) return
  try {
    if (categoryChain(id, await categoryMap(db, site, 'draft')).length >= maxCategoryDepth) {
      throw new APIError(`La jerarquía de categorías admite como máximo ${maxCategoryDepth} niveles.`, 400)
    }
  } catch (error) { routeError(error, 400) }
}

/** First delivery (ADR-007 §2.5): a category whose slug or parent would move
 * routes of published pages cannot change until the attested relocation exists. */
export async function assertCategoryRoutesStable(db: DB, site: number, id: string, next: { slug: unknown; parent: unknown }) {
  const published = await categoryMap(db, site, 'published')
  const current = published.get(id)
  if (!current) return
  const nextParent = positiveId(next.parent)
  if (current.slug === next.slug && current.parent === nextParent) return
  const dependent = await db.execute(sql`
    WITH RECURSIVE tree(id) AS (
      SELECT ${id}::text
      UNION SELECT l.document_id FROM content_links l JOIN tree t ON l.target_id = t.id
        WHERE l.collection = 'categories' AND l.target_collection = 'categories' AND l.field_path = 'parent' AND l.slot = 'published'
    )
    SELECT 1 FROM content_links l JOIN tree t ON l.target_id = t.id
    WHERE l.collection = 'pages' AND l.target_collection = 'categories' AND l.field_path = 'primaryCategory' AND l.slot = 'published'
    LIMIT 1`)
  if (dependent.rows.length) {
    throw new APIError('Esta categoría (o una subcategoría) tiene páginas publicadas: cambiar su slug o su categoría superior modificaría rutas publicadas. Esta operación requiere la reubicación atestada, todavía no disponible.', 409)
  }
}

/** A page follows the unified route model once it has a slug or a primary category. */
export function derivesRoute(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false
  const slug = Reflect.get(data, 'slug'), primary = Reflect.get(data, 'primaryCategory')
  return typeof slug === 'string' && slug.trim() !== '' || primary != null
}

/** Submit ('draft') and publish ('published'): complete components and a route
 * that still follows from the category data the transition relies on. */
export async function assertPageRoute(db: DB, site: number, content: Record<string, unknown>, mode: RouteMode) {
  validateComponents(content.sections, true)
  if (!derivesRoute(content)) return
  if (await derivePageRoute(db, site, { ...content }, mode) !== content.pathname) {
    throw new APIError(mode === 'draft'
      ? 'La ruta de la página ya no coincide con su categoría actual. Guarde de nuevo la página antes de enviarla a revisión.'
      : 'La ruta aprobada ya no coincide con las categorías publicadas. Devuelva la página a borrador, guárdela y solicite una nueva revisión.', 409)
  }
}

/** Rejects a page route equal to a category route of the site (legacy explicit routes included). */
export async function assertNotCategoryPath(db: DB, site: number, pathname: unknown, mode: RouteMode = 'draft') {
  if (typeof pathname !== 'string') return
  const categories = await categoryMap(db, site, mode)
  for (const node of categories.values()) {
    let categoryPath: string
    try { categoryPath = categoryPathname(node.id, categories) } catch { continue }
    if (categoryPath === pathname) throw new APIError(`La ruta ${pathname} pertenece a una categoría de este sitio. Cambie el slug de la página.`, 409)
  }
}

/** The other direction: a category (and every subcategory below it) may not take
 * a route already claimed by a page in any state (reserved, published, previous).
 * Runs under the same authority lock as page reservations, so the two
 * directions cannot race. */
export async function assertCategoryPathsFree(db: DB, site: number, id: string | null, next: { slug: unknown; parent: unknown }, mode: RouteMode = 'draft') {
  if (typeof next.slug !== 'string' || !next.slug) return
  // At publication the effective tree is the published one plus this category's approved values.
  const categories = await categoryMap(db, site, mode)
  const key = id ?? 'new-category'
  categories.set(key, { id: key, slug: next.slug, parent: positiveId(next.parent) })
  const paths = [...categories.values()].flatMap(node => {
    try {
      const chain = categoryChain(node.id, categories)
      return chain.some(entry => entry.id === key) ? [{ path: categoryPathname(node.id, categories), category: node.id }] : []
    } catch { return [] }
  })
  if (!paths.length) return
  // The landing page of a category (its current or published revision) may hold
  // that category's own route; any other owner blocks it.
  const taken = await db.execute<{ pathname: string }>(sql`SELECT c.pathname FROM route_claims c
    JOIN (VALUES ${sql.join(paths.map(({ path, category }) => sql`(${path}, ${category})`), sql`, `)}) AS t(pathname, category) ON t.pathname = c.pathname
    WHERE c.site_id = ${site} AND NOT (c.collection = 'pages' AND EXISTS (
      SELECT 1 FROM _pages_v v WHERE v.parent_id::text = c.document_id AND v.version_site_id = ${site}
        AND v.version_page_kind::text = 'category-landing' AND v.version_primary_category_id::text = t.category
        AND (v.id::text = (SELECT version_id FROM editorial_resources r WHERE r.collection = 'pages' AND r.document_id = c.document_id)
          OR v.id::text = (SELECT e.version_id FROM route_events e WHERE e.site_id = c.site_id AND e.collection = 'pages'
            AND e.document_id = c.document_id ORDER BY e.id DESC LIMIT 1))))
    LIMIT 1`)
  if (taken.rows[0]) throw new APIError(`La ruta ${taken.rows[0].pathname} ya pertenece a una página de este sitio. Elija otro slug para la categoría.`, 409)
}

/** Profile a category suggests for pages created in it (draft value). */
export async function categoryDefaultProfile(db: DB, site: number, category: unknown): Promise<BuiltinProfileId | null> {
  const id = positiveId(category)
  if (!id) return null
  const { rows: [row] } = await db.execute<{ profile: string | null }>(sql`SELECT v.version_default_profile::text AS profile
    FROM _categories_v v JOIN editorial_resources r ON r.collection = 'categories' AND r.document_id = v.parent_id::text AND r.version_id = v.id::text
    WHERE v.parent_id = ${Number(id)} AND v.version_site_id = ${site}`)
  return isBuiltinProfile(row?.profile) ? row.profile : null
}

/** ADR-007 §2.3–2.5: a category names as landing page only a page of its site
 * whose profile is `category-landing` and whose primary category is that
 * category; at publication, the published revision of that page. */
export async function assertLandingPage(db: DB, site: number, category: string | null, landing: unknown, mode: RouteMode) {
  if (landing == null) return
  const page = positiveId(landing)
  if (!page) throw new APIError('Página de aterrizaje no válida.', 400)
  if (!category) throw new APIError('Guarde la categoría antes de asignarle una página de aterrizaje.', 400)
  const version = mode === 'draft'
    ? sql`(SELECT version_id FROM editorial_resources WHERE collection = 'pages' AND document_id = ${page})`
    : sql`(SELECT e.version_id FROM route_events e JOIN route_claims c ON c.site_id = e.site_id AND c.collection = e.collection
        AND c.document_id = e.document_id AND c.pathname = e.pathname AND c.state = 'published'
        WHERE e.site_id = ${site} AND e.collection = 'pages' AND e.document_id = ${page} ORDER BY e.id DESC LIMIT 1)`
  const { rows } = await db.execute(sql`SELECT 1 FROM _pages_v v WHERE v.parent_id = ${Number(page)} AND v.version_site_id = ${site}
    AND v.id::text = ${version} AND v.version_page_kind::text = 'category-landing' AND v.version_primary_category_id::text = ${category}`)
  if (!rows.length) {
    throw new APIError(mode === 'draft'
      ? 'La página de aterrizaje debe tener el perfil «Página de categoría» y esta categoría como categoría principal.'
      : 'Publique primero la página de aterrizaje con el perfil «Página de categoría» y esta categoría como categoría principal.', mode === 'draft' ? 400 : 409)
  }
}
