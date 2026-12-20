'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { browserApi } from '../shared/browserApi'
import type { Messages } from '../shared/messages'

/** Borrar una consulta, con confirmación en dos pasos (sin ventanas del navegador). */
export function InquiryDelete({
  id,
  apiUrl,
  text,
}: {
  id: string
  apiUrl: string
  text: Pick<Messages, 'remove' | 'removeConfirm' | 'yes' | 'no' | 'removeFailed'>
}) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'confirm' | 'busy' | 'error'>('idle')
  async function remove() {
    setState('busy')
    const status = await browserApi(apiUrl)
      .DELETE('/v1/inquiries/{id}', { params: { path: { id } } })
      .then(result => result.response.status)
      .catch(() => 0)
    // 404: otra persona la borró mientras tanto.
    if (status === 204 || status === 404) return router.refresh()
    setState('error')
  }
  if (state === 'idle')
    return (
      <button type="button" className="cms-inquiries__remove" onClick={() => setState('confirm')}>
        {text.remove}
      </button>
    )
  return (
    <span className="cms-inquiries__confirm" role="group" aria-label={text.removeConfirm}>
      {state === 'error' ? text.removeFailed : text.removeConfirm}
      <button type="button" disabled={state === 'busy'} onClick={() => void remove()}>
        {text.yes}
      </button>
      <button type="button" disabled={state === 'busy'} onClick={() => setState('idle')}>
        {text.no}
      </button>
    </span>
  )
}
