import { headers } from 'next/headers'
import type { PayloadRequest, ServerProps } from 'payload'
import { activeSite } from '../../shared/activeSite'
import { categoryTree } from '../categories/tree'
import { typeFilters } from '../shared/pageTypes'
import { PageIntro } from './PageIntro'

/** Lleva al encabezado de la lista los tipos de página y las categorías que existen. */
export async function PageListHeader({ payload, user }: ServerProps) {
  const site = activeSite({ user, headers: await headers() } as PayloadRequest)
  const [{ docs: templates }, { docs: categories }] = await Promise.all([
    payload.find({
      collection: 'templates',
      overrideAccess: true,
      depth: 0,
      pagination: false,
      select: { name: true, key: true },
    }),
    payload.find({
      collection: 'categories',
      user,
      overrideAccess: false,
      depth: 0,
      pagination: false,
      select: { title: true, path: true, parent: true },
      // Sin sitio activo se mezclarían las de todos los mercados: no se ofrece el filtro.
      where: { site: { equals: site ?? 0 } },
    }),
  ])
  return (
    <PageIntro
      templates={templates.map(({ id, key, name }) => ({ id, key, name }))}
      categories={categoryTree(categories)}
      types={typeFilters(templates, categories)}
    />
  )
}
