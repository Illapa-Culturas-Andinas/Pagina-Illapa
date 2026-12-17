'use client'
import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import type { Messages } from '../shared/messages'

/** Respuesta del proveedor a una hoja. Se registra una sola vez y se envía al consumidor. */
export function ClaimAnswer({
  id,
  text,
}: {
  id: string
  text: Pick<Messages, 'claimAnswer' | 'claimAnswerHelp' | 'claimAnswerSend' | 'claimAnswerFailed' | 'no'>
}) {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'open' | 'busy' | 'error'>('idle')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const answer = String(new FormData(event.currentTarget).get('answer') ?? '')
    setState('busy')
    const response = await fetch(`/api/claims/${id}/response`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: answer }),
    }).catch(() => null)
    // 409: otra persona la respondió mientras tanto; al refrescar se ve su respuesta.
    if (response?.status === 204 || response?.status === 409) return router.refresh()
    setState('error')
  }
  if (state === 'idle')
    return (
      <button type="button" className="cms-inquiries__remove" onClick={() => setState('open')}>
        {text.claimAnswer}
      </button>
    )
  return (
    <form className="cms-claims__answer" onSubmit={submit}>
      <label htmlFor={`answer-${id}`}>{text.claimAnswerHelp}</label>
      <textarea id={`answer-${id}`} name="answer" rows={5} required maxLength={4000} />
      {state === 'error' && <p role="alert">{text.claimAnswerFailed}</p>}
      <span className="cms-inquiries__confirm">
        <button type="submit" disabled={state === 'busy'}>
          {text.claimAnswerSend}
        </button>
        <button type="button" disabled={state === 'busy'} onClick={() => setState('idle')}>
          {text.no}
        </button>
      </span>
    </form>
  )
}
