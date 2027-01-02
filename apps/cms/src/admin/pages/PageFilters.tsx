'use client'
import { useTranslation } from '@payloadcms/ui'
import { usePathname, useSearchParams } from 'next/navigation'
import { categoriesValue, filterValue, onlyCategoryValue, pagesUrl } from '../shared/listFilter'
import { ListLink } from '../shared/ListLink'
import { messagesFor } from '../shared/messages'

/** Encima de la lista de páginas: filtros de un clic por estado, sin salir del tipo o la categoría que se ve. */
export function PageFilters() {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const params = useSearchParams() ?? new URLSearchParams()
  const trash = usePathname()?.endsWith('/trash')
  const status = filterValue(params, '_status')
  const review = filterValue(params, 'reviewRequested') === 'true'
  const shown = {
    template: filterValue(params, 'template'),
    categories: categoriesValue(params),
    category: onlyCategoryValue(params),
  }
  const tabs = [
    { label: text.filterAll, href: pagesUrl(shown), active: !status && !review },
    {
      label: text.filterPublished,
      href: pagesUrl({ ...shown, status: 'published' }),
      active: status === 'published',
    },
    {
      label: text.filterDrafts,
      href: pagesUrl({ ...shown, status: 'draft' }),
      active: status === 'draft' && !review,
    },
    {
      label: text.filterReview,
      href: pagesUrl({ ...shown, status: 'draft', review: true }),
      active: review,
    },
  ]
  // En la papelera, Payload ya ofrece volver a la lista.
  if (trash) return null
  return (
    <nav className="cms-filters" aria-label={text.filterLabel}>
      {tabs.map(tab => (
        <ListLink key={tab.label} href={tab.href} aria-current={tab.active ? 'true' : undefined}>
          {tab.label}
        </ListLink>
      ))}
      <ListLink href="/admin/collections/pages/trash">{i18n.t('general:trash')}</ListLink>
    </nav>
  )
}
