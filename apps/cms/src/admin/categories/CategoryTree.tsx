'use client'
import { useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { useId, useState } from 'react'
import { pagesUrl } from '../shared/listFilter'
import { messagesFor } from '../shared/messages'
import { search, type CategoryNode } from './tree'

const editUrl = (id: number) => `/admin/collections/categories/${id}`
const branches = (nodes: readonly CategoryNode[]): number[] =>
  nodes.flatMap(({ id, children }) => (children.length ? [id, ...branches(children)] : []))

/** Cada categoría se abre y enseña las suyas, con enlaces a sus páginas y a su ficha. */
export function CategoryTree({ tree, canCreate }: { tree: CategoryNode[]; canCreate: boolean }) {
  const text = messagesFor(useTranslation().i18n.language)
  const base = useId()
  const [words, setWords] = useState('')
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())
  const searching = Boolean(words.trim())
  const shown = search(tree, words)
  const all = branches(tree)
  const allOpen = all.length > 0 && all.every(id => open.has(id))
  const toggle = (id: number) =>
    setOpen(before => {
      const after = new Set(before)
      if (!after.delete(id)) after.add(id)
      return after
    })

  const row = (node: CategoryNode, top: boolean) => {
    const opens = top || node.children.length > 0
    // Al buscar se abren solas las que contienen una coincidencia.
    const isOpen = opens && (open.has(node.id) || (searching && node.children.length > 0))
    const panel = `${base}-${node.id}`
    return (
      <li key={node.id}>
        <div className="cms-tree__row">
          {opens ? (
            <button type="button" aria-expanded={isOpen} aria-controls={panel} onClick={() => toggle(node.id)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <span>
                <strong>{node.title}</strong>
                <small>{node.path}</small>
              </span>
              <em>{text.subcategories(node.children.length)}</em>
            </button>
          ) : (
            <Link className="cms-tree__leaf" href={editUrl(node.id)} prefetch={false}>
              <strong>{node.title}</strong>
              <small>{node.path}</small>
            </Link>
          )}
          <div className="cms-tree__actions">
            {node.pages ? (
              <Link href={pagesUrl({ category: node.ids })} prefetch={false}>
                {text.pagesCount(node.pages)}
              </Link>
            ) : (
              <span>{text.pagesCount(0)}</span>
            )}
            <Link href={editUrl(node.id)} prefetch={false} aria-label={`${text.edit}: ${node.title}`}>
              {text.edit}
            </Link>
          </div>
        </div>
        {opens && (
          <div id={panel} hidden={!isOpen} className="cms-tree__inside">
            {node.children.length ? (
              <ul>{node.children.map(child => row(child, false))}</ul>
            ) : (
              <p>{text.noSubcategories}</p>
            )}
            {canCreate && (
              <Link href={`/admin/collections/categories/create?parent=${node.id}`} prefetch={false}>
                + {text.newSubcategory(node.title)}
              </Link>
            )}
          </div>
        )}
      </li>
    )
  }

  if (!tree.length) return <p>{text.noCategories}</p>
  return (
    <div className="cms-tree">
      <div className="cms-tree__tools">
        <input
          type="search"
          value={words}
          onChange={event => setWords(event.target.value)}
          placeholder={text.categorySearch}
          aria-label={text.categorySearch}
        />
        {all.length > 0 && !searching && (
          <button type="button" onClick={() => setOpen(new Set(allOpen ? [] : all))}>
            {allOpen ? text.closeAll : text.openAll}
          </button>
        )}
      </div>
      {shown.length ? <ul>{shown.map(node => row(node, true))}</ul> : <p>{text.categoryNotFound}</p>}
    </div>
  )
}
