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

export async function resolveAutoCards(req: PayloadRequest, page: Page, draft = false): Promise<void> {
  const site = idOf(page.site)
  for (const block of page.components ?? []) {
    if (block.blockType !== 'page-cards' || block.source !== 'auto' || block.hidden) continue
    const scope =
      block.autoFrom === 'category' ? ids([block.autoCategory]) : ids([page.category, ...(page.topics ?? [])])
    if (!scope.length || !site) {
      block.pages = []
      continue
    }
    const template = idOf(block.autoTemplate)
    const where: Where = {
      and: [
        { site: { equals: site } },
        { id: { not_equals: page.id } },
        { or: [{ category: { in: scope } }, { topics: { in: scope } }] },
        ...(template ? [{ template: { equals: template } }] : []),
        ...(draft ? [] : [{ _status: { equals: 'published' } }]),
      ],
    }
    const found = await req.payload.find({
      collection: 'pages',
      req,
      overrideAccess: true,
      depth: 1,
      limit: Math.min(48, Math.max(1, block.autoLimit ?? 8)),
      sort: ['-publishedAt', 'title'],
      where,
    })
    block.pages = found.docs
  }
}
