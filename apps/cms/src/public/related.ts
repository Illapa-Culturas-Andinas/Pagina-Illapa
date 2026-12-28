import type { PayloadRequest, Where } from 'payload'
import type { Page } from '../payload-types.ts'
import { idOf } from '../shared/access.ts'

/**
 * Enlazado automático. Un componente «Tarjetas de páginas» en modo automático no guarda una
 * lista a mano: muestra las páginas publicadas del sitio que guardan relación con la actual
 * (comparten categoría o tema) o que pertenecen a una categoría concreta. Así, publicar un
 * tour que pasa por Cusco lo hace aparecer solo en la página de Cusco y en sus guías.
 *
 * Se resuelve aquí, antes de proyectar: la proyección sigue siendo pura.
 */
const ids = (values: unknown[]) => values.map(idOf).filter((id): id is number => typeof id === 'number')
const scopeOf = (page: Pick<Page, 'category' | 'topics'>) => ids([page.category, ...(page.topics ?? [])])
const wordsOf = (text: string) =>
  new Set(
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .match(/[\p{L}\d]{4,}/gu) ?? [],
  )

type Candidate = Pick<Page, 'id' | 'title' | 'category' | 'topics' | 'path' | 'components'>
/** De qué trata: su título, su ruta (`/atractivos/lago-titicaca/…`) y, si es un tour, los lugares por los que pasa. */
const subjectOf = (page: Candidate) => {
  const facts = page.components?.find(block => block.blockType === 'tour-facts')
  return wordsOf([page.title, page.path, facts?.blockType === 'tour-facts' && facts.route].filter(Boolean).join(' '))
}
/** Páginas que se comparan para elegir las más afines, y tarjetas de una página sin ninguna afín. */
const pool = 200
const fallbackSize = 4
/** Un tour llamado «Laguna Humantay» es más afín que otro que solo pasa por ella. */
const titleWeight = 3

/**
 * Las candidatas más afines a la página, en orden: primero las que comparten más categorías y temas; a igualdad,
 * las que comparten palabras (título, ruta, lugares del tour), que pesan más cuantas menos candidatas las lleven:
 * «Humantay» decide, «Cusco» apenas. Sin nada en común se conserva el orden recibido. Con `fallback`, una página
 * sin ninguna afín muestra unas pocas en vez de quedarse sin enlaces.
 */
export function closest(page: Candidate, candidates: Candidate[], limit: number, fallback: boolean): number[] {
  const scope = new Set(scopeOf(page))
  const subject = subjectOf(page)
  const words = candidates.map(item => subjectOf(item))
  const titles = candidates.map(item => wordsOf(item.title))
  const uses = new Map<string, number>()
  for (const own of words) for (const word of own) uses.set(word, (uses.get(word) ?? 0) + 1)
  const scored = candidates.map((item, index) => ({
    id: item.id,
    shared: new Set(scopeOf(item).filter(id => scope.has(id))).size,
    likeness: [...words[index]!]
      .filter(word => subject.has(word))
      .reduce((sum, word) => sum + (titles[index]!.has(word) ? titleWeight : 1) / uses.get(word)!, 0),
  }))
  const related = scored.filter(item => item.shared)
  const chosen = related.length || !fallback ? related : scored
  return chosen
    .sort((a, b) => b.shared - a.shared || b.likeness - a.likeness)
    .slice(0, chosen === related ? limit : Math.min(limit, fallbackSize))
    .map(item => item.id)
}

export async function resolveAutoCards(req: PayloadRequest, page: Page, draft = false): Promise<void> {
  const site = idOf(page.site)
  const read = { collection: 'pages' as const, req, overrideAccess: true, sort: ['-publishedAt', 'title'] }
  for (const block of page.components ?? []) {
    if (block.blockType !== 'page-cards' || block.source !== 'auto' || block.hidden) continue
    block.pages = []
    if (!site) continue
    const limit = Math.min(48, Math.max(1, block.autoLimit ?? 8))
    const template = idOf(block.autoTemplate)
    const eligible: Where[] = [
      { site: { equals: site } },
      { id: { not_equals: page.id } },
      ...(template ? [{ template: { equals: template } }] : []),
      ...(draft ? [] : [{ _status: { equals: 'published' } }]),
    ]
    const within = (scope: number[]): Where => ({ or: [{ category: { in: scope } }, { topics: { in: scope } }] })

    if (block.autoFrom === 'category') {
      const scope = ids([block.autoCategory])
      if (!scope.length) continue
      const found = await req.payload.find({ ...read, depth: 1, limit, where: { and: [...eligible, within(scope)] } })
      block.pages = found.docs
      continue
    }

    // Con plantilla («solo tours») se comparan todas las suyas: si ninguna es afín, hay de dónde ofrecer.
    const scope = scopeOf(page)
    if (!scope.length && !template) continue
    const candidates = await req.payload.find({
      ...read,
      depth: 0,
      limit: pool,
      select: { title: true, path: true, category: true, topics: true, components: { 'tour-facts': { route: true } } },
      where: { and: template ? eligible : [...eligible, within(scope)] },
    })
    const chosen = closest(page, candidates.docs, limit, Boolean(template))
    if (!chosen.length) continue
    const found = await req.payload.find({ ...read, depth: 1, limit, where: { id: { in: chosen } } })
    block.pages = found.docs.sort((a, b) => chosen.indexOf(a.id) - chosen.indexOf(b.id))
  }
}
