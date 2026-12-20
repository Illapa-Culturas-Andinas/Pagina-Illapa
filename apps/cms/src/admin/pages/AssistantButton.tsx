'use client'
import { useDocumentInfo, useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { messagesFor } from '../shared/messages'

/** Abre el asistente de contenidos sobre esta página (solo si ya está guardada). */
export function AssistantButton() {
  const { id } = useDocumentInfo()
  const { i18n } = useTranslation()
  if (!id) return null
  const text = messagesFor(i18n.language)
  return (
    <div className="cms-assistant-open">
      <Link className="btn btn--style-secondary btn--size-small" href={`/admin/asistente?page=${id}`}>
        {text.assistantOpen}
      </Link>
      <p>{text.assistantOpenHelp}</p>
    </div>
  )
}
