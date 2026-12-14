'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { Messages } from '../shared/messages'

/** Borrar una consulta, con confirmación en dos pasos (sin ventanas del navegador). */
export function InquiryDelete({
  id,
  text,
}: {
  id: string
  text: Pick<Messages, 'remove' | 'removeConfirm' | 'yes' | 'no' | 'removeFailed'>
}) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'confirm' | 'busy' | 'error'>('idle')
  async function remove() {
    setState('busy')
    const response = await fetch(`/api/inquiries/${id}`, { method: 'DELETE', credentials: 'include' }).catch(() => null)
    if (response?.status === 204 || response?.status === 404) return router.refresh()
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
