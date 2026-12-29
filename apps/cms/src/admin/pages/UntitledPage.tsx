'use client'
import { useDocumentTitle, useFormFields, useTranslation } from '@payloadcms/ui'
import { useEffect } from 'react'
import { messagesFor } from '../shared/messages'

/** Mientras una página no tiene título, su encabezado dice «Página nueva» y no su número interno. */
export function UntitledPage() {
  const title = useFormFields(([fields]) => fields.title?.value)
  const { title: shown, setDocumentTitle } = useDocumentTitle()
  const { i18n } = useTranslation()
  const untitled = messagesFor(i18n.language).untitledPage
  useEffect(() => {
    if (title || shown === untitled) return
    // Después del efecto de Payload, que en el mismo momento pone el número.
    const timer = setTimeout(() => setDocumentTitle(untitled), 0)
    return () => clearTimeout(timer)
  }, [title, shown, untitled, setDocumentTitle])
  return null
}
