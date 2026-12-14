'use client'
import { useDocumentInfo, useFormFields, useTranslation } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { messagesFor } from '../shared/messages'

type Page = { id: number; title: string; site?: { name?: string } | null }

/**
 * Vista previa de la plantilla con una página real: muestra en la web cómo quedaría el
 * orden que se está probando, antes de guardarlo. Solo se guarda al pulsar «Guardar».
 */
export function TemplatePreview() {
  const { id } = useDocumentInfo()
  const { i18n } = useTranslation()
  const rows = useFormFields(([fields]) => fields.slots?.rows) as { id: string }[] | undefined
  const [pages, setPages] = useState<Page[]>([])
  const [page, setPage] = useState('')
  const [link, setLink] = useState<{ page: string; url: string | null } | null>(null)
  const text = messagesFor(i18n.language)

  useEffect(() => {
    if (!id) return
    fetch(
      `/api/pages?depth=1&limit=30&sort=-updatedAt&draft=true&where[template][equals]=${id}&select[title]=true&select[site]=true`,
      { credentials: 'include' },
    )
      .then(response => (response.ok ? response.json() : { docs: [] }))
      .then(({ docs }: { docs: Page[] }) => setPages(docs))
      .catch(() => {})
  }, [id])

  useEffect(() => {
    if (!page) return
    let cancelled = false
    fetch(`/api/templates/preview-link?page=${page}`, { credentials: 'include' })
      .then(response => response.json())
      .then((body: { url: string | null }) => {
        if (!cancelled) setLink({ page, url: body.url })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [page])

  if (!id) return null
  const order = (rows ?? []).map(row => row.id).join(',')
  const url = link?.page === page ? link.url : null // el enlace pertenece a la página elegida
  return (
    <details className="cms-template-preview">
      <summary>{text.templatePreview}</summary>
      {pages.length ? (
        <>
          <p>{text.templatePreviewHelp}</p>
          <select aria-label={text.templatePreviewPage} value={page} onChange={event => setPage(event.target.value)}>
            <option value="">{text.templatePreviewPage}</option>
            {pages.map(item => (
              <option key={item.id} value={item.id}>
                {item.title} · {item.site?.name ?? ''}
              </option>
            ))}
          </select>
          {url && (
            <iframe
              key={order}
              title={text.templatePreview}
              src={`${url}&order=${order}`}
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin"
            />
          )}
        </>
      ) : (
        <p>{text.templatePreviewEmpty}</p>
      )}
    </details>
  )
}
