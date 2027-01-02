import type { PayloadRequest } from 'payload'
import { activeSite } from '../../shared/activeSite.ts'

/** Dónde nace cada tipo de página: la primera de estas secciones que tenga el sitio. */
const homeOf: Record<string, readonly string[]> = {
  tour: ['/tours/'],
  destination: ['/destinos/', '/destinations/', '/atractivos/', '/atracoes/'],
  blog: ['/blog/'],
}

/** Categoría del sitio activo con la que se pidió crear (`?category=12`, `?parent=12`), si existe. */
export async function categoryFromQuery(req: PayloadRequest, name: 'category' | 'parent'): Promise<number | undefined> {
  const site = activeSite(req)
  const id = Number(req.query?.[name])
  const paths = name === 'category' ? homeOf[String(req.query?.template)] : undefined
  const asked = Number.isSafeInteger(id) && id > 0
  if (!site || (!asked && !paths)) return undefined
  const { docs } = await req.payload.find({
    collection: 'categories',
    req,
    overrideAccess: true,
    depth: 0,
    pagination: false,
    select: { path: true },
    where: { and: [{ site: { equals: site } }, asked ? { id: { equals: id } } : { path: { in: [...paths!] } }] },
  })
  if (asked) return docs[0]?.id
  return paths!.flatMap(path => docs.filter(category => category.path === path))[0]?.id
}
