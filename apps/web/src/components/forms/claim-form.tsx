'use client'
import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { platformApi, submission } from '@platform/contracts/client'
import type { Claim, SiteLocale } from '@platform/contracts/content'
import type { Messages } from '../../lib/messages'
import { HumanCheck, type HumanCheckHandle } from './human-check'
import './claim-form.css'

type Registered = { number: string; createdAt: string; mailed: boolean; claim: Claim }
type State = 'idle' | 'sending' | 'error'

/** Datos del proveedor que encabezan cada hoja. */
export type Provider = { name: string; taxId?: string; address?: string }

/**
 * Hoja del libro de reclamaciones. La API la registra con un número correlativo y envía una
 * copia por correo; aquí, al terminar, se muestra la hoja registrada para imprimirla o guardarla.
 * Si el envío falla, lo escrito se conserva.
 */
export function ClaimForm({
  apiUrl,
  turnstileKey,
  siteId,
  locale,
  provider,
  text,
}: {
  apiUrl: string
  turnstileKey?: string
  siteId: string
  locale: SiteLocale
  provider: Provider
  text: Messages
}) {
  const id = useId()
  const [state, setState] = useState<State>('idle')
  const human = useRef<HumanCheckHandle>(null)
  const [done, setDone] = useState<Registered | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const value = (name: string) => String(data.get(name) ?? '').trim()
    const optional = (name: string) => value(name) || undefined
    const claim: Claim = {
      siteId,
      language: locale,
      firstName: value('firstName'),
      lastName: value('lastName'),
      documentType: value('documentType') as Claim['documentType'],
      documentNumber: value('documentNumber'),
      email: value('email'),
      phone: value('phone'),
      address: value('address'),
      guardian: optional('guardian'),
      kind: value('kind') as Claim['kind'],
      goodType: value('goodType') as Claim['goodType'],
      service: value('service'),
      amount: optional('amount'),
      tripDate: optional('tripDate'),
      detail: value('detail'),
      request: value('request'),
      accepted: true,
      website: value('website') as '',
    }
    setState('sending')
    try {
      // La clave evita que un doble clic o un reintento de la red registre dos hojas.
      const key = (form.dataset.key ??= crypto.randomUUID().replaceAll('-', ''))
      const token = await human.current?.token()
      const { data, response } = await platformApi(apiUrl).POST('/v1/claims', {
        params: submission(key, token),
        body: claim,
      })
      if (response.status !== 201 || !data) throw new Error(String(response.status))
      const { number, createdAt, mailed } = data
      setDone({ number, createdAt, mailed, claim })
      setState('idle')
    } catch {
      human.current?.renew()
      setState('error')
    }
  }

  const header = (
    <header className="claim-sheet__provider">
      <strong>{provider.name}</strong>
      {provider.taxId && <span>RUC {provider.taxId}</span>}
      {provider.address && <span>{provider.address}</span>}
    </header>
  )

  if (done) {
    const { claim } = done
    const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
      new Date(done.createdAt),
    )
    const row = (label: string, content: ReactNode) =>
      content ? (
        <>
          <dt>{label}</dt>
          <dd>{content}</dd>
        </>
      ) : null
    return (
      <section className="claim-sheet" aria-live="polite">
        <p className="claim-sheet__done form-done" role="status">
          {text.claimDone} {done.mailed ? text.claimDoneMail : text.claimDoneSave}
        </p>
        <div className="claim-sheet__paper">
          <h2>
            {text.claimSheet} N.º {done.number}
          </h2>
          {header}
          <dl>
            {row(text.claimDate, date)}
            {row(text.claimConsumer, `${claim.firstName} ${claim.lastName}`)}
            {row(text.claimDocument, `${claim.documentType.toUpperCase()} ${claim.documentNumber}`)}
            {row(text.yourEmail, claim.email)}
            {row(text.claimPhone, claim.phone)}
            {row(text.claimAddress, claim.address)}
            {row(text.claimGuardian, claim.guardian)}
            {row(text.claimKind, claim.kind === 'claim' ? text.claimKindClaim : text.claimKindComplaint)}
            {row(claim.goodType === 'product' ? text.claimProduct : text.claimService, claim.service)}
            {row(text.claimAmount, claim.amount)}
            {row(text.claimTripDate, claim.tripDate)}
            {row(text.claimDetail, claim.detail)}
            {row(text.claimRequest, claim.request)}
          </dl>
          <p className="claim-form__note">{text.claimNoticeDeadline}</p>
          <p className="claim-form__note">{text.claimNoticeOther}</p>
        </div>
        <button className="button button--solid button--upper claim-sheet__print" type="button" onClick={() => print()}>
          {text.claimPrint}
        </button>
      </section>
    )
  }

  const input = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`${id}-${name}`}>
        {label}
        {props.required === false && <span className="claim-form__optional"> ({text.claimOptional})</span>}
      </label>
      <input id={`${id}-${name}`} name={name} required {...props} />
    </div>
  )
  const choice = (name: string, value: string, label: string, hint?: string, checked = false) => (
    <label className="claim-form__choice">
      <input type="radio" name={name} value={value} required defaultChecked={checked} />
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
    </label>
  )
  return (
    <form className="claim-form" onSubmit={submit}>
      <div className="claim-sheet__paper claim-sheet__paper--head">
        <h2>{text.claimSheet}</h2>
        {header}
      </div>

      <fieldset>
        <legend>1. {text.claimStepConsumer}</legend>
        <div className="claim-form__grid">
          {input('firstName', text.claimFirstName, { maxLength: 80, autoComplete: 'given-name' })}
          {input('lastName', text.claimLastName, { maxLength: 80, autoComplete: 'family-name' })}
          <div className="field">
            <label htmlFor={`${id}-documentType`}>{text.claimDocumentType}</label>
            <select id={`${id}-documentType`} name="documentType" required defaultValue="passport">
              <option value="passport">{text.claimPassport}</option>
              <option value="dni">DNI</option>
              <option value="ce">{text.claimForeignCard}</option>
            </select>
          </div>
          {input('documentNumber', text.claimDocumentNumber, {
            minLength: 5,
            maxLength: 20,
            pattern: '[A-Za-z0-9\\-]+',
          })}
          {input('email', text.yourEmail, { type: 'email', maxLength: 254, autoComplete: 'email' })}
          {input('phone', text.claimPhone, {
            type: 'tel',
            minLength: 6,
            maxLength: 24,
            pattern: '[+0-9][0-9 \\(\\)\\-]+',
            autoComplete: 'tel',
          })}
        </div>
        {input('address', text.claimAddress, { maxLength: 200, autoComplete: 'street-address' })}
        {input('guardian', text.claimGuardian, { maxLength: 160, required: false })}
      </fieldset>

      <fieldset>
        <legend>2. {text.claimStepService}</legend>
        <div className="claim-form__choices" role="radiogroup" aria-label={text.claimGoodType}>
          {choice('goodType', 'service', text.claimService, undefined, true)}
          {choice('goodType', 'product', text.claimProduct)}
        </div>
        {input('service', text.claimServiceName, { maxLength: 200 })}
        <div className="claim-form__grid">
          {input('amount', text.claimAmount, { maxLength: 40, required: false, placeholder: 'USD 0.00' })}
          {input('tripDate', text.claimTripDate, { type: 'date', required: false })}
        </div>
      </fieldset>

      <fieldset>
        <legend>3. {text.claimStepDetail}</legend>
        <div className="claim-form__choices" role="radiogroup" aria-label={text.claimKind}>
          {choice('kind', 'claim', text.claimKindClaim, text.claimKindClaimHint)}
          {choice('kind', 'complaint', text.claimKindComplaint, text.claimKindComplaintHint)}
        </div>
        <div className="field">
          <label htmlFor={`${id}-detail`}>{text.claimDetail}</label>
          <textarea id={`${id}-detail`} name="detail" rows={6} required maxLength={3000} />
        </div>
        <div className="field">
          <label htmlFor={`${id}-request`}>{text.claimRequest}</label>
          <textarea id={`${id}-request`} name="request" rows={3} required maxLength={2000} />
        </div>
      </fieldset>

      <label className="claim-form__choice">
        <input type="checkbox" name="accepted" required />
        <span>{text.claimAccept}</span>
      </label>
      <p className="claim-form__note">{text.claimNoticeDeadline}</p>
      <p className="claim-form__note">{text.claimNoticeOther}</p>

      {/* Campo trampa para robots: las personas no lo ven ni lo rellenan. */}
      <input className="form-trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {turnstileKey && <HumanCheck siteKey={turnstileKey} action="claim" locale={locale} ref={human} />}
      {state === 'error' && (
        <p className="form-error" role="alert">
          {text.claimError}
        </p>
      )}
      <button className="button button--solid button--upper" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? text.sending : text.claimSend}
      </button>
    </form>
  )
}
