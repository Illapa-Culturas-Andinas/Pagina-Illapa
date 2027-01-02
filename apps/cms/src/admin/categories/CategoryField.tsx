'use client'
import { FieldDescription, FieldError, FieldLabel, useDocumentInfo, useField, useTranslation } from '@payloadcms/ui'
import type { RelationshipFieldClientProps } from 'payload'
import { idOf } from '../../shared/access'
import { messagesFor } from '../shared/messages'
import { trailTo, without } from './tree'
import { useCategories } from './useCategories'

/**
 * Elegir una categoría paso a paso: primero la principal y, si tiene, una de sus subcategorías.
 * En la ficha de una categoría no ofrece la propia ni las que tiene dentro.
 */
export function CategoryField({ field, path, readOnly }: RelationshipFieldClientProps) {
  const text = messagesFor(useTranslation().i18n.language)
  const { value, setValue, showError, disabled } = useField<number | { id: number } | null>({ path })
  const { id, collectionSlug } = useDocumentInfo()
  const { site, tree, ready, failed } = useCategories()
  const options = collectionSlug === 'categories' && id ? without(tree, Number(id)) : tree
  const trail = trailTo(options, idOf(value))
  const last = trail.at(-1)
  // Un desplegable por nivel elegido, más el de las subcategorías que aún se pueden elegir.
  const levels = [options, ...trail.map(node => node.children)].filter((nodes, level) => !level || nodes.length)
  const locked = Boolean(readOnly || disabled || !ready)
  return (
    <div className={`field-type cms-category${showError ? ' error' : ''}`}>
      <FieldLabel label={field.label} path={path} required={field.required} />
      <FieldError path={path} showError={showError} />
      {levels.map((nodes, level) => {
        const above = trail[level - 1]
        const name = above ? text.subcategoryOf(above.title) : String(text.category)
        return (
          <select
            key={above?.id ?? 'top'}
            id={level ? undefined : `field-${path.replaceAll('.', '__')}`}
            aria-label={name}
            disabled={locked}
            value={trail[level]?.id ?? ''}
            onChange={event => setValue(Number(event.target.value) || above?.id || null)}
          >
            <option value="">
              {above ? text.categoryNoSub : collectionSlug === 'categories' ? text.categoryIsTop : text.categoryNone}
            </option>
            {nodes.map(node => (
              <option key={node.id} value={node.id}>
                {node.title}
              </option>
            ))}
          </select>
        )
      })}
      {failed && <p role="alert">{text.categoriesFailed}</p>}
      {!site && <p>{text.categoryNeedsSite}</p>}
      {last && collectionSlug !== 'categories' && <p>{text.categoryAddress(last.path)}</p>}
      <FieldDescription description={field.admin?.description} path={path} />
    </div>
  )
}
