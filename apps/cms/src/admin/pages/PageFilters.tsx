'use client'
import { useTranslation } from '@payloadcms/ui'
import { useSearchParams } from 'next/navigation'
import { categoriesValue, filterValue, newPageUrl, pagesUrl } from '../shared/listFilter'
import { ListLink } from '../shared/ListLink'
import { messagesFor } from '../shared/messages'

type Template = { id: number; key?: string | null; name: string }

/** Encima de la lista de páginas: filtros de un clic por estado y, si se ve un solo tipo, cuál es. */
export function PageFilters({ templates }: { templates: Template[] }) {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const params = useSearchParams() ?? new URLSearchParams()
  const template = templates.find(item => String(item.id) === filterValue(params, 'template'))
  const status = filterValue(params, '_status')
  const review = filterValue(params, 'reviewRequested') === 'true'
  const type = { template: template?.id, categories: categoriesValue(params) }
  const typeName = text.templates[template?.key as keyof typeof text.templates] ?? template?.name
  const tabs = [
    { label: text.filterAll, href: pagesUrl({ ...type }), active: !status && !review },
    {
      label: text.filterPublished,
      href: pagesUrl({ ...type, status: 'published' }),
      active: status === 'published',
    },
    {
      label: text.filterDrafts,
      href: pagesUrl({ ...type, status: 'draft' }),
      active: status === 'draft' && !review,
    },
    {
      label: text.filterReview,
      href: pagesUrl({ ...type, status: 'draft', review: true }),
      active: review,
    },
  ]
  return (
    <div className="cms-filters">
      <nav aria-label={text.filterLabel}>
        {tabs.map(tab => (
          <ListLink key={tab.label} href={tab.href} aria-current={tab.active ? 'true' : undefined}>
            {tab.label}
          </ListLink>
        ))}
      </nav>
      {template && (
        <p>
          {text.onlyShowing} <strong>{typeName}</strong>. <ListLink href={pagesUrl()}>{text.seeAllPages}</ListLink>
          {' · '}
          <ListLink href={newPageUrl(template.key)}>
            {text.newTemplate[template.key as keyof typeof text.newTemplate] ?? `${text.newOf} ${template.name}`}
          </ListLink>
        </p>
      )}
    </div>
  )
}
