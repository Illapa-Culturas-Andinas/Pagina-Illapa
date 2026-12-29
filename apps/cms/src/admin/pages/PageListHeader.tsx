import type { ServerProps } from 'payload'
import { PageFilters } from './PageFilters'

/** Lleva a los filtros de la lista los tipos de página que existen. */
export async function PageListHeader({ payload }: ServerProps) {
  const { docs } = await payload.find({
    collection: 'templates',
    overrideAccess: true,
    depth: 0,
    pagination: false,
    select: { name: true, key: true },
  })
  return <PageFilters templates={docs.map(({ id, key, name }) => ({ id, key, name }))} />
}
