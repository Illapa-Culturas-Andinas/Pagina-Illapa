'use client'
import { useId, useState, type FormEvent } from 'react'
import type { Inquiry } from '../../../../packages/contracts/content.ts'
import type { Messages } from '../lib/messages'

type State = 'idle' | 'sending' | 'sent' | 'error'

/**
 * Formulario de consultas. Envía la consulta a la API, que la guarda; el equipo la lee en el
 * CMS. Si el envío falla, los datos escritos se conservan y se ofrece WhatsApp como alternativa.
 */
export function InquiryForm({ apiUrl, siteId, whatsapp, text }: { apiUrl: string; siteId: string; whatsapp?: string; text: Messages }) {
  const id = useId()
  const [state, setState] = useState<State>('idle')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget, data = new FormData(form)
    const body: Inquiry = { siteId, name: String(data.get('name')).trim(), email: String(data.get('email')).trim(), message: String(data.get('message')).trim(), website: String(data.get('website')) as '' }
    setState('sending')
    try {
      // La clave evita duplicados si la persona pulsa dos veces o la red reintenta.
      const key = form.dataset.key ??= crypto.randomUUID().replaceAll('-', '')
      const response = await fetch(`${apiUrl}/v1/inquiries`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify(body) })
      if (response.status !== 202) throw new Error(String(response.status))
      form.reset(); delete form.dataset.key
      setState('sent')
    } catch { setState('error') }
  }

  if (state === 'sent') return <p className="contact__sent" role="status">{text.inquirySent}</p>
  return <form className="contact__form" onSubmit={submit}>
    <label htmlFor={`${id}-name`}>{text.yourName}</label>
    <input id={`${id}-name`} name="name" required maxLength={120} autoComplete="name" />
    <label htmlFor={`${id}-email`}>{text.yourEmail}</label>
    <input id={`${id}-email`} name="email" type="email" required maxLength={254} autoComplete="email" />
    <label htmlFor={`${id}-message`}>{text.message}</label>
    <textarea id={`${id}-message`} name="message" rows={5} required maxLength={4000} aria-describedby={`${id}-hint`} />
    <p id={`${id}-hint`} className="contact__hint">{text.messageHint}</p>
    {/* Campo trampa para robots: las personas no lo ven ni lo rellenan. */}
    <input className="contact__trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
    {state === 'error' && <p className="contact__error" role="alert">{text.inquiryError}{whatsapp && <> <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">{text.whatsapp}</a></>}</p>}
    <button className="button button--solid" type="submit" disabled={state === 'sending'}>{state === 'sending' ? text.sending : text.sendInquiry}</button>
  </form>
}
