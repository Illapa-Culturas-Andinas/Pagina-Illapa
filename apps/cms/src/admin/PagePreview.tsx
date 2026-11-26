'use client'

import React, { useEffect, useState } from 'react'
import { isPagePreview, type PagePreview, type PagePreviewBlock, type PagePreviewImage, type PagePreviewRichNode } from '../editorial/pagePreviewContract'

const stateLabels: Record<string, string> = {
  draft: 'borrador', 'in-review': 'en revisión', approved: 'aprobado', published: 'publicado', rejected: 'rechazado',
}

/** Destinations are shown, never followed: the CMS serves no public pages and
 * leaving the panel would discard unsaved edits.
 */
function Destination({ pathname, className, children }: { pathname: string; className?: string; children: React.ReactNode }) {
  return <span className={['page-preview__destination', className].filter(Boolean).join(' ')} data-pathname={pathname}>
    <span className="page-preview__link">{children}</span> <small>(destino: {pathname})</small></span>
}

function RichText({ nodes }: { nodes: PagePreviewRichNode[] }) {
  return <>{nodes.map((node, index) => <RichNode key={index} node={node} />)}</>
}

function RichNode({ node }: { node: PagePreviewRichNode }): React.ReactNode {
  switch (node.type) {
    case 'text': {
      let value: React.ReactNode = node.text
      if (node.italic) value = <em>{value}</em>
      if (node.bold) value = <strong>{value}</strong>
      return value
    }
    case 'linebreak': return <br />
    case 'link': return node.target?.pathname
      ? <Destination pathname={node.target.pathname}><RichText nodes={node.children} /></Destination>
      : <span className="page-preview__unavailable"><RichText nodes={node.children} /></span>
    case 'paragraph': return <p><RichText nodes={node.children} /></p>
    // Editorial headings sit below the panel, page and block headings.
    case 'heading': {
      const Tag = node.tag === 'h1' || node.tag === 'h2' ? 'h5' : 'h6'
      return <Tag data-level={node.tag}><RichText nodes={node.children} /></Tag>
    }
    case 'quote': return <blockquote><RichText nodes={node.children} /></blockquote>
    case 'list': {
      const Tag = node.tag
      return <Tag><RichText nodes={node.children} /></Tag>
    }
    case 'listitem': return <li><RichText nodes={node.children} /></li>
  }
}

function PreviewImage({ image }: { image: PagePreviewImage | null }) {
  if (!image) return <p className="page-preview__placeholder">Imagen no disponible.</p>
  // Private, unoptimized URL: the asset endpoint rechecks membership and withdrawal.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={image.url} alt={image.alt} loading="lazy" />
}

function Block({ block }: { block: PagePreviewBlock }) {
  return <section className={`page-preview__block page-preview__block--${block.type}`} aria-labelledby={`page-preview-block-${block.index}`}
    data-block-index={block.index} data-block-type={block.type}>
    <h4 id={`page-preview-block-${block.index}`}>{block.heading}</h4>
    {block.type === 'prose' && <RichText nodes={block.body} />}
    {block.type === 'selection' && <ol>{block.items.map((item, index) => <li key={index}>{item.target
      ? item.target.pathname ? <Destination pathname={item.target.pathname}>{item.target.title}</Destination> : item.target.title
      : 'Contenido relacionado no disponible'}</li>)}</ol>}
    {(block.type === 'governed-image' || block.type === 'hero') && <>
      {block.type === 'hero' && block.text && <p>{block.text}</p>}<PreviewImage image={block.image} />
    </>}
    {block.type === 'cta' && <>
      {block.text && <p>{block.text}</p>}
      {block.target?.pathname ? <Destination className="page-preview__cta" pathname={block.target.pathname}>{block.label || 'Enlace sin configurar'}</Destination>
        : <span className="page-preview__cta page-preview__unavailable">{block.label || 'Enlace sin configurar'}</span>}
    </>}
    {block.type === 'gallery' && <ol className="page-preview__gallery">{block.items.map((item, index) => <li key={index}>
      <figure><PreviewImage image={item.image} />{item.caption && <figcaption>{item.caption}</figcaption>}</figure>
    </li>)}</ol>}
    {block.diagnostics.length > 0 && <ul className="page-preview__diagnostics" aria-label={`Diagnóstico del bloque ${block.index + 1}`}>
      {block.diagnostics.map((item, index) => <li key={`${item.code}-${index}`} data-diagnostic={item.code}>{item.message}</li>)}
    </ul>}
  </section>
}

type View = { request: string; status: 'loading' | 'ready' | 'forbidden' | 'stale' | 'error'; data?: PagePreview; message?: string }

/** Only the saved identity is sent. Local form content never enters this request. */
export function PagePreviewPanel({ siteId, id, version, editorialState, dirty }: {
  siteId: string
  id: string
  version: string
  editorialState: string
  dirty: boolean
}) {
  const [attempt, setAttempt] = useState(0)
  const requestKey = [siteId, id, version, editorialState, attempt].join('|')
  const [view, setView] = useState<View>({ request: requestKey, status: 'loading' })
  const [width, setWidth] = useState<'mobile' | 'desktop'>('desktop')
  const current: View = view.request === requestKey ? view : { request: requestKey, status: 'loading' }
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ siteId, id, version })
    fetch('/api/editorial/page-preview?' + params, { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body: unknown = await response.json().catch(() => null)
        if (response.status === 403) setView({ request: requestKey, status: 'forbidden' })
        else if (response.status === 409) setView({ request: requestKey, status: 'stale' })
        else if (!response.ok) setView({ request: requestKey, status: 'error' })
        else if (!isPagePreview(body)) setView({ request: requestKey, status: 'error' })
        else setView({ request: requestKey, status: 'ready', data: body })
      })
      .catch((error: Error) => { if (!controller.signal.aborted) setView({ request: requestKey, status: 'error', message: error.message }) })
    return () => controller.abort()
  }, [siteId, id, version, editorialState, attempt, requestKey])

  const data = current.data
  const loading = current.status === 'loading'
  return <section className="page-preview" aria-label="Vista previa estructural">
    <div className="page-preview__header">
      <div><h2>Vista previa estructural</h2><p>Muestra la versión guardada, no la plantilla pública de Next.js.</p></div>
      {/* aria-disabled keeps keyboard focus while the request is in flight. */}
      <button type="button" aria-disabled={loading} onClick={() => { if (!loading) setAttempt(value => value + 1) }}>Actualizar vista previa</button>
    </div>
    <p>Estado editorial: <strong>{stateLabels[editorialState] ?? editorialState}</strong> · Documento {data?.id ?? id} · Versión {data?.version ?? version}</p>
    {dirty && <p role="status" className="page-preview__notice">Hay cambios sin guardar. La preview continúa mostrando exclusivamente el documento {id}, versión {version}.</p>}
    {current.status === 'loading' && <p role="status">Cargando la vista previa guardada…</p>}
    {current.status === 'forbidden' && <p role="alert">Sin permiso para esta vista previa. Compruebe la membresía vigente y que el sitio no esté archivado.</p>}
    {current.status === 'stale' && <p role="alert">La versión guardada cambió. Recargue la versión guardada para actualizar la preview.</p>}
    {current.status === 'error' && <p role="alert">No se pudo cargar la vista previa. Intente actualizarla; sus cambios locales se conservan.</p>}
    {data && <>
      <div className="page-preview__sizes" role="group" aria-label="Ancho de la vista previa">
        <button type="button" aria-pressed={width === 'mobile'} onClick={() => setWidth('mobile')}>Móvil (390 px)</button>
        <button type="button" aria-pressed={width === 'desktop'} onClick={() => setWidth('desktop')}>Escritorio (960 px)</button>
      </div>
      <div className="page-preview__canvas" data-testid="page-preview-canvas" data-width={width} aria-busy={loading}
        style={{ width: width === 'mobile' ? '390px' : 'min(100%, 960px)' }}>
        <article>
          <h3>{data.title}</h3>
          {data.sections.length ? data.sections.map(block => <Block key={`${block.index}-${block.type}`} block={block} />)
            : <p>La versión guardada todavía no tiene bloques.</p>}
        </article>
      </div>
    </>}
  </section>
}
