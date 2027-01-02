'use client'
import { useDocumentInfo } from '@payloadcms/ui'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { PageLinks as Read } from '../../collections/pages/links'
import type { Linkable } from './links'
import type { SeoTexts } from './texts'

/** En la ficha de una página: enlaces rotos, los que convendría añadir y las páginas que se pisan con ella. */
export function PageLinks({ text }: { text: SeoTexts }) {
  const { id, lastUpdateTime } = useDocumentInfo()
  const [read, setRead] = useState<Read | 'failed' | null>(null)
  const [copied, setCopied] = useState('')

  // Otra vez tras cada guardado: lo corregido deja de salir.
  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    fetch(`/api/pages/${id}/links`, { credentials: 'include', signal: controller.signal })
      .then(async response => setRead(response.ok ? ((await response.json()) as Read) : 'failed'))
      .catch(() => controller.signal.aborted || setRead('failed'))
    return () => controller.abort()
  }, [id, lastUpdateTime])

  const copy = async (path: string) => {
    await navigator.clipboard.writeText(path)
    setCopied(path)
  }
  const list = (title: string, pages: Linkable[], withCopy = false) =>
    pages.length > 0 && (
      <>
        <h5>{title}</h5>
        {withCopy && <p>{text.ideasHow}</p>}
        <ul>
          {pages.map(page => (
            <li key={page.id}>
              <Link href={`/admin/collections/pages/${page.id}`} prefetch={false}>
                {page.title}
              </Link>
              <small>{page.path}</small>
              {withCopy && (
                <button
                  type="button"
                  className="btn btn--style-secondary btn--size-small"
                  aria-label={`${text.copyPath}: ${page.title}`}
                  onClick={() => void copy(page.path)}
                >
                  {copied === page.path ? text.copied : text.copyPath}
                </button>
              )}
            </li>
          ))}
        </ul>
      </>
    )

  return (
    <section className="cms-seo cms-seo__links">
      <h4>{text.around}</h4>
      {!id ? (
        <p>{text.aroundNew}</p>
      ) : read === 'failed' ? (
        <p role="alert">{text.aroundFailed}</p>
      ) : (
        read && (
          <>
            <p>
              {text.aroundLead} {text.linkedFrom(read.linkedFrom)}
              {!read.broken.length && !read.repeated.length && !read.rivals.length && ` ${text.aroundFine}`}
            </p>
            {read.broken.length > 0 && (
              <>
                <h5 data-warning>{text.broken}</h5>
                <ul>
                  {read.broken.map(path => (
                    <li key={path}>
                      <code>{path}</code>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {list(text.repeated, read.repeated)}
            {list(text.rivals, read.rivals)}
            {list(text.ideas, read.ideas, true)}
            {list(text.mentions, read.mentions)}
          </>
        )
      )}
    </section>
  )
}
