'use client'
import { useListDrawerContext, useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { trailTo, type CategoryNode } from '../categories/tree'
import { filterValue, newPageUrl, onlyCategoryValue, pagesUrl } from '../shared/listFilter'
import { ListLink } from '../shared/ListLink'
import { messagesFor } from '../shared/messages'
import type { typeFilters } from '../shared/pageTypes'

type Props = {
  templates: { id: number; key?: string | null; name: string }[]
  categories: CategoryNode[]
  types: ReturnType<typeof typeFilters>
}

/** Encabezado de «Páginas»: el filtro por tipo y categoría, qué va en lo que se ve y el botón para crear una así. */
export function PageIntro({ templates, categories, types }: Props) {
  const text = messagesFor(useTranslation().i18n.language)
  const params = useSearchParams() ?? new URLSearchParams()
  const trash = usePathname()?.endsWith('/trash')
  const { isInDrawer } = useListDrawerContext()
  const router = useRouter()
  if (isInDrawer || trash) return null

  const template = templates.find(item => String(item.id) === filterValue(params, 'template'))
  const key = template?.key as keyof typeof text.templates
  const only = onlyCategoryValue(params)
  const trail = only === 'none' ? [] : trailTo(categories, Number(only?.[0]))
  const category = trail.at(-1)
  const title = template
    ? (text.templates[key] ?? template.name)
    : category
      ? `${text.pagesOf} ${trail.map(node => node.title).join(' › ')}`
      : text.pages
  const lead = template
    ? text.sectionLead[key]
    : category
      ? `${text.addressIs} ${category.path}`
      : text.sectionLead.other
  const type = types.find(item => item.template === template?.id)
  const shown = {
    template: template?.id,
    categories: type?.categories,
    status: filterValue(params, '_status') as 'draft' | 'published' | null,
    review: filterValue(params, 'reviewRequested') === 'true',
  }
  const option = (node: CategoryNode) => (
    <option key={node.id} value={node.id}>
      {node.title}
    </option>
  )
  // Las subcategorías de cualquier nivel, seguidas: un grupo no admite otro dentro.
  const inside = (node: CategoryNode): CategoryNode[] => node.children.flatMap(child => [child, ...inside(child)])
  return (
    <header className="cms-intro gutter--left gutter--right">
      <h1>{title}</h1>
      {lead && <p>{lead}</p>}
      <Link
        className="btn btn--style-primary btn--size-medium"
        href={newPageUrl(template?.key, category?.id)}
        prefetch={false}
      >
        {template ? (text.newTemplate[key] ?? `${text.newOf} ${template.name}`) : text.newPage}
      </Link>
      <nav className="cms-filters cms-filters--types" aria-label={text.typeLabel}>
        <ListLink href={pagesUrl({ status: shown.status, review: shown.review })} aria-current={!template || undefined}>
          {text.filterAll}
        </ListLink>
        {types.map(({ key, ...filter }) => (
          <ListLink
            key={key}
            href={pagesUrl({ ...filter, status: shown.status, review: shown.review })}
            aria-current={filter.template === template?.id || undefined}
          >
            {text.templates[key]}
          </ListLink>
        ))}
      </nav>
      {categories.length > 0 && (
        <label>
          {text.onlyCategory}
          <select
            value={only === 'none' ? 'none' : (category?.id ?? '')}
            onChange={({ target: { value } }) => {
              const ids = trailTo(categories, Number(value)).at(-1)?.ids
              router.push(pagesUrl({ ...shown, category: value === 'none' ? 'none' : ids }))
            }}
          >
            <option value="">{text.everyCategory}</option>
            <option value="none">{text.withoutCategory}</option>
            {categories.map(node =>
              node.children.length ? (
                <optgroup key={node.id} label={node.title}>
                  <option value={node.id}>{text.allOf(node.title)}</option>
                  {inside(node).map(option)}
                </optgroup>
              ) : (
                option(node)
              ),
            )}
          </select>
        </label>
      )}
    </header>
  )
}
