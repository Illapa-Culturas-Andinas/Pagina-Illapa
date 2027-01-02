'use client'
import { FieldDescription, FieldError, FieldLabel, useField, useTranslation } from '@payloadcms/ui'
import type { RelationshipFieldClientProps } from 'payload'
import { idOf } from '../../shared/access'
import { messagesFor } from '../shared/messages'
import type { CategoryNode } from './tree'
import { useCategories } from './useCategories'

/** Marcar varias categorías, cada subcategoría bajo la suya. */
export function CategoriesField({ field, path, readOnly }: RelationshipFieldClientProps) {
  const text = messagesFor(useTranslation().i18n.language)
  const { value, setValue, showError, disabled } = useField<(number | { id: number })[] | null>({ path })
  const { tree, ready, failed } = useCategories()
  const chosen = (Array.isArray(value) ? value : []).map(item => Number(idOf(item)))
  const locked = Boolean(readOnly || disabled || !ready)
  const box = ({ id, title }: CategoryNode) => (
    <label>
      <input
        type="checkbox"
        checked={chosen.includes(id)}
        disabled={locked}
        onChange={event => setValue(event.target.checked ? [...chosen, id] : chosen.filter(item => item !== id))}
      />
      {title}
    </label>
  )
  const list = (nodes: CategoryNode[]) => (
    <ul>
      {nodes.map(node => (
        <li key={node.id}>
          {box(node)}
          {node.children.length > 0 && list(node.children)}
        </li>
      ))}
    </ul>
  )
  return (
    <div className={`field-type cms-category cms-category--many${showError ? ' error' : ''}`}>
      <FieldLabel label={field.label} path={path} />
      <FieldError path={path} showError={showError} />
      <FieldDescription description={field.admin?.description} path={path} />
      {failed && <p role="alert">{text.categoriesFailed}</p>}
      {tree.map(node => {
        const marked = node.ids.filter(id => chosen.includes(id)).length
        return (
          <details key={node.id}>
            <summary>
              {node.title}
              {marked > 0 && <span className="cms-status cms-status--published">{text.marked(marked)}</span>}
            </summary>
            {list([node])}
          </details>
        )
      })}
    </div>
  )
}
