'use client'
import { useId, useState, type FormEvent } from 'react'
import { platformApi, submission } from '@platform/contracts/client'
import type { Inquiry, InquirySource } from '@platform/contracts/content'
import type { Messages } from '../../lib/messages'
import './inquiry-form.css'

type State = 'idle' | 'sending' | 'sent' | 'error'

const field = (data: FormData, name: string) => String(data.get(name) ?? '').trim()

/**
 * Formulario de consultas. Envía la consulta a la API, que la guarda; el equipo la lee en el
 * CMS. Si el envío falla, los datos escritos se conservan y se ofrece WhatsApp como alternativa.
 * `compact` es la versión del pie: sin etiquetas visibles ni texto de ayuda.
 */
export function InquiryForm({
  apiUrl,
  siteId,
  source,
  whatsapp,
  text,
  compact = false,
}: {
  apiUrl: string
  siteId: string
  /** Página donde está el formulario: así ventas y el CRM saben de qué tour viene la consulta. */
  source: InquirySource
  whatsapp?: string
  text: Messages
  compact?: boolean
}) {
  const id = useId()
  const [state, setState] = useState<State>('idle')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const body: Inquiry = {
      siteId,
      name: field(data, 'name'),
      email: field(data, 'email'),
      message: field(data, 'message'),
      website: field(data, 'website') as '',
      source,
    }
    setState('sending')
    try {
      // La clave evita duplicados si la persona pulsa dos veces o la red reintenta.
      const key = (form.dataset.key ??= crypto.randomUUID().replaceAll('-', ''))
      const { response } = await platformApi(apiUrl).POST('/v1/inquiries', { params: submission(key), body })
      if (response.status !== 202) throw new Error(String(response.status))
      form.reset()
      delete form.dataset.key
      setState('sent')
    } catch {
      setState('error')
    }
  }

  if (state === 'sent') {
    return (
      <p className="form-done" role="status">
        {text.inquirySent}
      </p>
    )
  }
  const label = compact ? 'visually-hidden' : undefined
  return (
    <form className={`inquiry-form${compact ? ' inquiry-form--compact' : ''}`} onSubmit={submit}>
      <div className="field">
        <label className={label} htmlFor={`${id}-name`}>
          {text.yourName}
        </label>
        <input
          id={`${id}-name`}
          name="name"
          required
          maxLength={120}
          autoComplete="name"
          placeholder={compact ? text.yourName : undefined}
        />
      </div>
      <div className="field">
        <label className={label} htmlFor={`${id}-email`}>
          {text.yourEmail}
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
          placeholder={compact ? text.yourEmail : undefined}
        />
      </div>
      <div className="field">
        <label className={label} htmlFor={`${id}-message`}>
          {text.message}
        </label>
        <textarea
          id={`${id}-message`}
          name="message"
          rows={compact ? 3 : 4}
          required
          maxLength={4000}
          placeholder={compact ? text.message : undefined}
          aria-describedby={compact ? undefined : `${id}-hint`}
        />
        {!compact && (
          <p id={`${id}-hint`} className="inquiry-form__hint">
            {text.messageHint}
          </p>
        )}
      </div>
      {/* Campo trampa para robots: las personas no lo ven ni lo rellenan. */}
      <input className="inquiry-form__trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {state === 'error' && (
        <p className="inquiry-form__error" role="alert">
          {text.inquiryError}
          {whatsapp && (
            <>
              {' '}
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">
                {text.whatsapp}
              </a>
            </>
          )}
        </p>
      )}
      <button
        className={`button button--solid button--upper${compact ? '' : ' button--block'}`}
        type="submit"
        disabled={state === 'sending'}
      >
        {state === 'sending' ? text.sending : text.sendInquiry}
      </button>
    </form>
  )
}
