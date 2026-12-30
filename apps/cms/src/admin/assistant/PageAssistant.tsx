'use client'
import { useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'
import { useEffect } from 'react'
import { useAssistant } from './Dock'
import { Suggestions } from './Suggestions'

/**
 * El asistente dentro del formulario de una página: le dice a la barra qué página está abierta
 * y propone textos en cada campo.
 */
export function PageAssistant() {
  const { id } = useDocumentInfo()
  const title = useFormFields(([fields]) => fields.title?.value)
  const modified = useFormModified()
  const assistant = useAssistant()
  const setPage = assistant?.setPage

  useEffect(() => {
    setPage?.(id ? { id: Number(id), title: typeof title === 'string' ? title : '', modified } : null)
  }, [setPage, id, title, modified])
  useEffect(() => () => setPage?.(null), [setPage])

  if (!assistant?.apiUrl) return null
  return <Suggestions apiUrl={assistant.apiUrl} autocomplete={assistant.autocomplete} pageId={id ? Number(id) : null} />
}
