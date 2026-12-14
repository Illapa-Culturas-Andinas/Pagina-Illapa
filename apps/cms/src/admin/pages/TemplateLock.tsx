'use client'
import { useFormFields, useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { useEffect } from 'react'
import { messagesFor } from '../shared/messages'

/**
 * En una página con plantilla, los componentes y su orden son los de la plantilla: se
 * ocultan los controles de añadir, quitar y arrastrar, y se enlaza a la plantilla, que es
 * donde un cambio de orden vale para todas las páginas a la vez.
 */
export function TemplateLock() {
  const template = useFormFields(([fields]) => fields.template?.value) as number | { id: number } | null | undefined
  const { i18n } = useTranslation()
  const id = template && typeof template === 'object' ? template.id : template
  useEffect(() => {
    if (id) document.body.dataset.cmsTemplate = 'true'
    else delete document.body.dataset.cmsTemplate
    return () => {
      delete document.body.dataset.cmsTemplate
    }
  }, [id])
  if (!id) return null
  const text = messagesFor(i18n.language)
  return (
    <p className="cms-template-note">
      {text.templateNote} <Link href={`/admin/collections/templates/${id}`}>{text.templateEdit}</Link>
    </p>
  )
}
