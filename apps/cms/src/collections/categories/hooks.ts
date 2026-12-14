import type { CollectionAfterChangeHook } from 'payload'

const system = { skipActivity: true } // trabajo del sistema: no es una acción de la persona

/**
 * Al cambiar la ruta de una categoría (su slug o su categoría superior), se recalculan las
 * rutas de sus subcategorías y de sus páginas. Las páginas publicadas dejan además una
 * redirección desde su ruta antigua (lo hace su propio hook al guardarse).
 */
export const propagatePath: CollectionAfterChangeHook = async ({ doc, previousDoc, operation, req }) => {
  if (operation !== 'update' || !previousDoc?.path || previousDoc.path === doc.path) return doc
  const inside = { overrideAccess: true, depth: 0, req } as const

  const children = await req.payload.find({
    collection: 'categories',
    ...inside,
    limit: 200,
    select: { path: true },
    where: { parent: { equals: doc.id } },
  })
  for (const child of children.docs) {
    await req.payload.update({ collection: 'categories', id: child.id, ...inside, context: system, data: {} })
  }

  const pages = await req.payload.find({
    collection: 'pages',
    ...inside,
    limit: 1000,
    select: { path: true },
    where: { category: { equals: doc.id } },
  })
  for (const page of pages.docs) {
    await req.payload.update({ collection: 'pages', id: page.id, ...inside, context: system, data: {} })
  }
  return doc
}
