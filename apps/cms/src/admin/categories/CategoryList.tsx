import { SetStepNav } from '@payloadcms/ui'
import { headers } from 'next/headers'
import Link from 'next/link'
import type { ListViewServerProps, PayloadRequest, Where } from 'payload'
import { idOf } from '../../shared/access'
import { activeSite } from '../../shared/activeSite'
import { messagesFor } from '../shared/messages'
import { CategoryTree } from './CategoryTree'
import { categoryTree } from './tree'

/** Lista de categorías: cada una con sus subcategorías dentro y cuántas páginas tiene. */
export async function CategoryList({ payload, user, i18n, hasCreatePermission }: ListViewServerProps) {
  const text = messagesFor(i18n.language)
  const site = activeSite({ user, headers: await headers() } as PayloadRequest)
  const mine = { user, overrideAccess: false, depth: 0, pagination: false } as const
  const where: Where = site ? { site: { equals: site } } : {}
  const [{ docs: sites }, { docs: categories }, { docs: pages }] = await Promise.all([
    payload.find({
      collection: 'sites',
      ...mine,
      sort: 'name',
      select: { name: true },
      where: site ? { id: { equals: site } } : {},
    }),
    payload.find({
      collection: 'categories',
      ...mine,
      select: { title: true, path: true, parent: true, site: true },
      where,
    }),
    payload.find({
      collection: 'pages',
      ...mine,
      draft: true,
      select: { category: true },
      where: { and: [where, { category: { exists: true } }] },
    }),
  ])
  const pagesOf = new Map<number, number>()
  for (const { category } of pages) {
    const id = idOf(category)
    if (id) pagesOf.set(id, (pagesOf.get(id) ?? 0) + 1)
  }
  const rows = categories.map(({ id, title, path, parent, site: owner }) => ({ id, title, path, parent, owner }))
  return (
    <div className="cms-categories gutter--left gutter--right">
      <SetStepNav nav={[{ label: text.categories }]} />
      <header className="cms-intro">
        <h1>{text.categories}</h1>
        <p>{text.categoriesLead}</p>
        {hasCreatePermission && (
          <Link
            className="btn btn--style-primary btn--size-medium"
            href="/admin/collections/categories/create"
            prefetch={false}
          >
            {text.newCategory}
          </Link>
        )}
      </header>
      {sites.map(({ id, name }) => (
        <section key={id}>
          {sites.length > 1 && <h2>{name}</h2>}
          <CategoryTree
            tree={categoryTree(
              rows.filter(({ owner }) => idOf(owner) === id),
              pagesOf,
            )}
            canCreate={Boolean(hasCreatePermission && site)}
          />
        </section>
      ))}
    </div>
  )
}
