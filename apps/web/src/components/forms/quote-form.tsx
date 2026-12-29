'use client'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { platformApi, submission } from '@platform/contracts/client'
import type { Inquiry, InquirySource } from '@platform/contracts/content'
import { maxGroup } from '../../lib/group'
import type { Messages } from '../../lib/messages'
import { quoteLines, quoteMessage, today, validEmail, validPhone } from '../../lib/quote'
import type { Market } from '../../lib/site'
import { Counter } from '../ui/counter'
import { Icon } from '../ui/icon'
import { HumanCheck, type HumanCheckHandle } from './human-check'
import './quote-form.css'

type State = 'idle' | 'sending' | 'sent' | 'error'
type Field = 'date' | 'name' | 'email' | 'phone'
type Errors = Partial<Record<Field, string>>

const empty = {
  tripType: '',
  date: '',
  undecided: false,
  adults: 2,
  children: 0,
  name: '',
  email: '',
  phone: '',
  message: '',
  website: '',
}

/**
 * Solicitud de cotización en dos pasos: el viaje y los datos de contacto. El tour o la campaña de la
 * página se añade solo. Todo viaja ordenado dentro del mensaje de la consulta, que la API guarda y
 * el equipo lee en el CMS. Sin API, o si falla, la misma solicitud se abre escrita en WhatsApp.
 */
export function QuoteForm({
  apiUrl,
  turnstileKey,
  whatsapp,
  market,
  source,
  subject,
  isTour,
  departure,
  text,
}: {
  apiUrl?: string
  turnstileKey?: string
  whatsapp?: string
  market: Market
  /** Página donde está el formulario: así ventas y el CRM saben de qué tour viene la consulta. */
  source: InquirySource
  subject: string
  isTour: boolean
  departure?: string
  text: Messages
}) {
  const id = useId()
  const [step, setStep] = useState<1 | 2>(1)
  const [state, setState] = useState<State>('idle')
  const [values, setValues] = useState(empty)
  const [errors, setErrors] = useState<Errors>({})
  const form = useRef<HTMLFormElement>(null)
  const title = useRef<HTMLParagraphElement>(null)
  // La clave evita duplicados si se pulsa dos veces o la red reintenta; si cambian los datos, es otra consulta.
  const attempt = useRef({ body: '', key: '' })
  const moved = useRef(false)
  const human = useRef<HumanCheckHandle>(null)

  // Al cambiar de paso o terminar, el foco va al título: quien usa lector de pantalla sabe dónde está.
  useEffect(() => {
    if (moved.current) title.current?.focus()
    moved.current = false
  }, [step, state])

  const set = <K extends keyof typeof empty>(name: K, value: (typeof empty)[K]) => {
    setValues(current => ({ ...current, [name]: value }))
    setErrors(current => ({ ...current, [name === 'undecided' ? 'date' : name]: undefined }))
  }
  const go = (next: 1 | 2) => {
    moved.current = true
    setErrors({})
    setState('idle')
    setStep(next)
  }

  const clean = (value: string) => value.trim()
  const lines = quoteLines(
    {
      subject,
      isTour,
      tripType: values.tripType || undefined,
      date: values.undecided ? undefined : values.date || undefined,
      departure,
      adults: values.adults,
      children: values.children,
      phone: clean(values.phone) || undefined,
    },
    text,
    market.locale,
  )
  const chat =
    whatsapp &&
    `https://wa.me/${whatsapp}?text=${encodeURIComponent(
      [
        text.quoteHello,
        ...(clean(values.name) ? [`${text.yourName}: ${clean(values.name)}`] : []),
        quoteMessage(lines, clean(values.message)),
      ].join('\n'),
    )}`

  const check = (): Errors => {
    if (step === 1) {
      if (departure || values.undecided) return {}
      return !values.date || values.date < today() ? { date: text.quoteErrorDate } : {}
    }
    const phone = clean(values.phone)
    return {
      ...(clean(values.name) ? {} : { name: text.quoteErrorName }),
      ...(!apiUrl || validEmail(clean(values.email)) ? {} : { email: text.quoteErrorEmail }),
      ...(!phone || validPhone(phone) ? {} : { phone: text.quoteErrorPhone }),
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (state === 'sending') return
    const found = check()
    setErrors(found)
    const [first] = Object.keys(found)
    if (first) return form.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
    if (step === 1) return go(2)
    if (!apiUrl) {
      window.open(chat, '_blank', 'noopener')
      return
    }

    const body: Inquiry = {
      siteId: market.siteId,
      name: clean(values.name),
      email: clean(values.email),
      message: quoteMessage(lines, clean(values.message)),
      website: values.website as '',
      source,
    }
    const written = JSON.stringify(body)
    setState('sending')
    try {
      if (attempt.current.body !== written)
        attempt.current = { body: written, key: crypto.randomUUID().replaceAll('-', '') }
      const token = await human.current?.token()
      const { response } = await platformApi(apiUrl).POST('/v1/inquiries', {
        params: submission(attempt.current.key, token),
        body,
      })
      if (response.status !== 202) throw new Error(String(response.status))
      moved.current = true
      setState('sent')
    } catch {
      human.current?.renew()
      setState('error')
    }
  }

  /** Atributos y aviso de un campo con error. */
  const flag = (name: Field) =>
    errors[name] ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-${name}-error` } : {}
  const problem = (name: Field) =>
    errors[name] && (
      <p className="quote__problem" id={`${id}-${name}-error`}>
        {errors[name]}
      </p>
    )
  const optional = <small> ({text.claimOptional})</small>

  if (state === 'sent') {
    return (
      <div className="quote quote--sent">
        <p className="quote__step" ref={title} tabIndex={-1} role="status">
          <Icon name="check" />
          {text.inquirySent}
        </p>
        <dl className="quote__summary">
          {lines.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {chat && (
          <a className="button button--green button--block" href={chat} target="_blank" rel="noopener noreferrer">
            <Icon name="whatsapp" />
            {text.quoteChat}
          </a>
        )}
      </div>
    )
  }

  return (
    <form className="quote" data-step={step} ref={form} onSubmit={submit} noValidate>
      <p className="quote__step" ref={title} tabIndex={-1}>
        <strong>{step === 1 ? text.quoteStepTrip : text.quoteStepContact}</strong>
        <span>
          {text.quoteStep} {step}/2
        </span>
      </p>

      {step === 1 ? (
        <>
          {!isTour && (
            <div className="field">
              <label htmlFor={`${id}-type`}>{text.quoteType}</label>
              <select
                id={`${id}-type`}
                name="tripType"
                value={values.tripType}
                onChange={event => set('tripType', event.target.value)}
              >
                <option value="">{text.quoteTypeAny}</option>
                {[text.quoteTypeCultural, text.quoteTypeTrekking, text.quoteTypeAdventure].map(type => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </div>
          )}
          {departure ? (
            <p className="quote__departure">
              <Icon name="calendar" />
              <span>{text.departure}</span>
              <strong>{departure}</strong>
            </p>
          ) : (
            <div className="field">
              <label htmlFor={`${id}-date`}>{text.bookDate}</label>
              <input
                id={`${id}-date`}
                name="date"
                type="date"
                value={values.undecided ? '' : values.date}
                disabled={values.undecided}
                // El mínimo se pone al entrar: el servidor no sabe qué día es para quien visita.
                onFocus={event => (event.currentTarget.min = today())}
                onChange={event => set('date', event.target.value)}
                {...flag('date')}
              />
              {problem('date')}
              <label className="quote__check">
                <input
                  type="checkbox"
                  checked={values.undecided}
                  onChange={event => set('undecided', event.target.checked)}
                />
                {text.quoteNoDate}
              </label>
            </div>
          )}
          <Counter
            label={text.bookAdultsLabel}
            hint={text.bookAdultsHint}
            value={values.adults}
            min={1}
            max={maxGroup - values.children}
            onChange={value => set('adults', value)}
            text={text}
          />
          <Counter
            label={text.bookChildrenLabel}
            hint={text.bookChildrenHint}
            value={values.children}
            min={0}
            max={maxGroup - values.adults}
            onChange={value => set('children', value)}
            text={text}
          />
          {values.adults + values.children === maxGroup && <p className="quote__hint">{text.bookMax}</p>}
        </>
      ) : (
        <>
          <div className="field">
            <label htmlFor={`${id}-name`}>{text.yourName}</label>
            <input
              id={`${id}-name`}
              name="name"
              required
              maxLength={120}
              autoComplete="name"
              value={values.name}
              onChange={event => set('name', event.target.value)}
              {...flag('name')}
            />
            {problem('name')}
          </div>
          {apiUrl && (
            <div className="field">
              <label htmlFor={`${id}-email`}>{text.yourEmail}</label>
              <input
                id={`${id}-email`}
                name="email"
                type="email"
                required
                maxLength={254}
                autoComplete="email"
                value={values.email}
                onChange={event => set('email', event.target.value)}
                {...flag('email')}
              />
              {problem('email')}
            </div>
          )}
          {apiUrl && (
            <div className="field">
              <label htmlFor={`${id}-phone`}>WhatsApp{optional}</label>
              <input
                id={`${id}-phone`}
                name="phone"
                type="tel"
                maxLength={30}
                autoComplete="tel"
                placeholder={text.quotePhoneHint}
                value={values.phone}
                onChange={event => set('phone', event.target.value)}
                {...flag('phone')}
              />
              {problem('phone')}
            </div>
          )}
          <div className="field">
            <label htmlFor={`${id}-message`}>
              {text.message}
              {optional}
            </label>
            <textarea
              id={`${id}-message`}
              name="message"
              rows={2}
              maxLength={3000}
              value={values.message}
              onChange={event => set('message', event.target.value)}
            />
          </div>
          {/* Campo trampa para robots: las personas no lo ven ni lo rellenan. */}
          <input
            className="form-trap"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={values.website}
            onChange={event => set('website', event.target.value)}
          />
          {apiUrl && turnstileKey && (
            <HumanCheck siteKey={turnstileKey} action="inquiry" locale={market.locale} ref={human} />
          )}
        </>
      )}

      {state === 'error' && (
        <p className="form-error" role="alert">
          {text.inquiryError}{' '}
          {chat && (
            <a href={chat} target="_blank" rel="noopener noreferrer">
              {text.whatsapp}
            </a>
          )}
        </p>
      )}

      <div className="quote__actions">
        {step === 2 && (
          <button type="button" className="quote__back" onClick={() => go(1)}>
            {text.quoteBack}
          </button>
        )}
        <button className="button button--solid button--upper" type="submit" disabled={state === 'sending'}>
          {step === 1 ? text.quoteNext : state === 'sending' ? text.sending : apiUrl ? text.quoteSend : text.send}
        </button>
      </div>
    </form>
  )
}
