import { normalizePathname } from './pathname.ts'
import type { PageKind } from '../profiles/model.ts'

/** ADR-007 §2.5: canonical routes derive from the category hierarchy and the
 * page slug. Pure and deterministic; persistence, uniqueness and history stay
 * in the route registry (route_claims / route_events).
 */

export const maxCategoryDepth = 4
export const maxSegmentLength = 80

const segmentPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Every `pageKind`; only `home` and `category-landing` change the derivation. */
export type PageProfile = PageKind

/** A category as seen by the derivation: its own segment and its parent's id. */
export type CategoryNode = { id: string; slug: string; parent: string | null }

export type RouteDerivationCode = 'invalid-segment' | 'missing-category' | 'cycle' | 'too-deep' | 'landing-without-category' | 'home-with-category'

export class RouteDerivationError extends Error {
  readonly code: RouteDerivationCode
  constructor(code: RouteDerivationCode, message: string) {
    super(message)
    this.code = code
  }
}

/** Editors type names; the server keeps only a normalized ASCII segment. */
export function normalizeSegment(value: unknown): string {
  if (typeof value !== 'string' || value.length > 500 || /[\x00-\x1f\x7f]/.test(value)) {
    throw new RouteDerivationError('invalid-segment', 'El slug no es válido.')
  }
  const segment = value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (!segment || segment.length > maxSegmentLength || !segmentPattern.test(segment)) {
    throw new RouteDerivationError('invalid-segment', `Use un slug de hasta ${maxSegmentLength} letras sin acentos, números y guiones.`)
  }
  return segment
}

/** Root-first chain of a category, validated against cycles and depth. */
export function categoryChain(categoryId: string, categories: ReadonlyMap<string, CategoryNode>): CategoryNode[] {
  const chain: CategoryNode[] = []
  const seen = new Set<string>()
  let current: string | null = categoryId
  while (current !== null) {
    if (seen.has(current)) throw new RouteDerivationError('cycle', 'La jerarquía de categorías contiene un ciclo.')
    seen.add(current)
    const node = categories.get(current)
    if (!node) throw new RouteDerivationError('missing-category', 'La categoría no existe en este sitio.')
    chain.unshift(node)
    if (chain.length > maxCategoryDepth) {
      throw new RouteDerivationError('too-deep', `La jerarquía admite como máximo ${maxCategoryDepth} niveles.`)
    }
    current = node.parent
  }
  return chain
}

function join(segments: readonly string[]): string {
  return normalizePathname(segments.length ? '/' + segments.join('/') + '/' : '/')
}

export function categoryPathname(categoryId: string, categories: ReadonlyMap<string, CategoryNode>): string {
  return join(categoryChain(categoryId, categories).map(node => normalizeSegment(node.slug)))
}

export type PageRouteInput = { profile: PageProfile; slug: unknown; primaryCategory: string | null }

/** The single canonical route of a page. Secondary categories never take part. */
export function pagePathname(page: PageRouteInput, categories: ReadonlyMap<string, CategoryNode>): string {
  if (page.profile === 'home') {
    if (page.primaryCategory !== null) throw new RouteDerivationError('home-with-category', 'La portada no puede pertenecer a una categoría.')
    return '/'
  }
  if (page.profile === 'category-landing') {
    if (page.primaryCategory === null) throw new RouteDerivationError('landing-without-category', 'Una página de categoría necesita su categoría principal.')
    return categoryPathname(page.primaryCategory, categories)
  }
  const slug = normalizeSegment(page.slug)
  const parents = page.primaryCategory === null ? [] : categoryChain(page.primaryCategory, categories).map(node => normalizeSegment(node.slug))
  return join([...parents, slug])
}

export type RouteImpact = { pageId: string; from: string; to: string }
export type RouteConflict = { pathname: string; pageIds: string[]; reason: 'duplicate-target' | 'reserved' }
export type RouteImpactReport = { changes: RouteImpact[]; conflicts: RouteConflict[] }

const byFrom = (a: RouteImpact, b: RouteImpact) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0

/** Published pages whose canonical route changes if the category map changes,
 * and every target that collides with another target or with any route the
 * registry holds for a different owner. `reserved` must include reserved,
 * published and previous (historical) claims: the registry keeps an outgoing
 * route as `previous` under its owner, so even an owner that moves away in the
 * same plan still blocks it (swaps need an explicit attested transfer, ADR-007).
 * Owners are identified by collection and document (`ownerKey`), never by the
 * numeric ID alone, so `tours:7` and `pages:7` are different owners. Every
 * target is checked, including first publications (no published route yet).
 * Used for the explicit impact review; it never applies the change.
 */
export const ownerKey = (collection: string, documentId: string) => `${collection}:${documentId}`

export function routeImpact(
  pages: readonly (PageRouteInput & { id: string; publishedPathname: string | null })[],
  proposed: ReadonlyMap<string, CategoryNode>,
  reserved: ReadonlyMap<string, string> = new Map(),
): RouteImpactReport {
  const changes: RouteImpact[] = []
  const targets = new Map<string, string[]>()
  for (const page of pages) {
    const to = pagePathname(page, proposed)
    if (page.publishedPathname && to !== page.publishedPathname) changes.push({ pageId: page.id, from: page.publishedPathname, to })
    if (!page.publishedPathname || to !== page.publishedPathname) targets.set(to, [...targets.get(to) ?? [], page.id])
  }
  const conflicts: RouteConflict[] = []
  for (const [pathname, pageIds] of targets) {
    if (pageIds.length > 1) conflicts.push({ pathname, pageIds: [...pageIds].sort(), reason: 'duplicate-target' })
    const owner = reserved.get(pathname)
    if (owner !== undefined && !pageIds.some(page => ownerKey('pages', page) === owner)) conflicts.push({ pathname, pageIds: [...pageIds].sort(), reason: 'reserved' })
  }
  return { changes: changes.sort(byFrom), conflicts: conflicts.sort((a, b) => a.pathname < b.pathname ? -1 : 1) }
}
