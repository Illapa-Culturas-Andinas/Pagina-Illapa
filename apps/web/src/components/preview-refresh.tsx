'use client'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

/** Dentro del marco del CMS: cada vez que el editor guarda (o se autoguarda) el borrador,
 * el CMS avisa y la vista previa vuelve a pedir la página al servidor. */
export function PreviewRefresh() {
  const router = useRouter()
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const type = (event.data as { type?: string } | null)?.type
      if (type === 'payload-document-event' || type === 'payload-live-preview') router.refresh()
    }
    window.addEventListener('message', onMessage)
    // Aviso de «listo» que espera el panel de vista previa de Payload.
    window.parent?.postMessage({ type: 'payload-live-preview', ready: true }, '*')
    return () => window.removeEventListener('message', onMessage)
  }, [router])
  return null
}
