'use client'
import { useAuth, useDocumentInfo, useFormFields, useTranslation } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { type Account, outranks } from '../../shared/access'
import { messagesFor } from '../shared/messages'

type Setup = { secret: string; uri: string }
type Email = { available: boolean; required: boolean }
type Reply = {
  enabled?: boolean
  byEmail?: boolean
  sent?: boolean
  secret?: string
  uri?: string
  errors?: { message: string }[]
}

async function post(path: string, body?: unknown): Promise<{ ok: boolean; body: Reply | null }> {
  const response = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  return { ok: response.ok, body: (await response.json().catch(() => null)) as Reply | null }
}

/**
 * Verificación en dos pasos, en la ficha de la cuenta. Cada persona activa o desactiva la suya, con
 * una aplicación o por correo;
 * quien manda sobre otra cuenta puede restablecer la de otra cuenta, sin ver nunca su clave.
 */
export function TwoFactor() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const saved = useFormFields(([fields]) => Boolean(fields.totpEnabled?.value))
  const role = useFormFields(([fields]) => fields.role?.value) as Account['role']
  const area = useFormFields(([fields]) => fields.area?.value) as Account['area']
  const savedEmail = useFormFields(([fields]) => Boolean(fields.emailCodeEnabled?.value))
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [byEmail, setByEmail] = useState<boolean | null>(null)
  const [email, setEmail] = useState<Email>({ available: false, required: false })
  const [emailSent, setEmailSent] = useState(false)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})

  const own = Boolean(user) && String(user?.id) === String(id)
  useEffect(() => {
    if (!own) return
    fetch('/api/users/email-code', { credentials: 'include' })
      .then(response => (response.ok ? response.json() : null))
      .then((body: Email | null) => body && setEmail(body))
      .catch(() => {})
  }, [own])

  if (!id || !user) return null
  const active = enabled ?? saved
  const chosen = byEmail ?? savedEmail
  // Con las dos activas manda la aplicación; si es obligatoria, sin aplicación el código llega por correo.
  const emailActive = !active && (chosen || (own && email.required))
  // La restablece quien manda sobre esa cuenta.
  const canReset = outranks(user as unknown as Account, { role, area })
  if (!own && !(canReset && (active || chosen))) return null

  async function run(path: string, body?: unknown) {
    setState({ busy: true })
    const reply = await post(path, body)
    setState(reply.ok ? {} : { error: reply.body?.errors?.[0]?.message ?? text.twoFactorFailed })
    return reply.ok ? reply.body : null
  }
  const start = async () => {
    const reply = await run('/api/users/totp/setup')
    if (!reply?.secret || !reply.uri) return
    setSetup({ secret: reply.secret, uri: reply.uri })
    setEmailSent(false)
    setCode('')
  }
  const sendEmail = async () => {
    if (!(await run('/api/users/email-code/send'))) return
    setEmailSent(true)
    setSetup(null)
    setCode('')
  }
  const finishEmail = async () => {
    const reply = await run(`/api/users/email-code/${chosen ? 'disable' : 'enable'}`, { code })
    if (!reply) return
    setByEmail(Boolean(reply.enabled))
    setEmailSent(false)
    setCode('')
  }
  const finish = async (path: string) => {
    const reply = await run(path, { code })
    if (!reply) return
    setEnabled(Boolean(reply.enabled))
    setSetup(null)
    setCode('')
  }
  const codeInput = (
    <input
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={code}
      onChange={event => setCode(event.target.value.replace(/\D/g, ''))}
      aria-label={text.twoFactorCode}
      placeholder="000000"
    />
  )
  const button = (label: string, action: () => void, disabled = false) => (
    <button
      type="button"
      className="btn btn--style-secondary btn--size-small"
      disabled={state.busy || disabled}
      onClick={action}
    >
      {label}
    </button>
  )

  return (
    <section className="cms-two-factor">
      <h3>{text.twoFactorTitle}</h3>
      <p>
        {active ? text.twoFactorOn : emailActive ? text.twoFactorByEmail : text.twoFactorOff}
        {own && email.required && ` ${text.twoFactorRequired}`}
      </p>
      {!own &&
        button(
          text.twoFactorReset,
          () =>
            void run(`/api/users/${id}/totp/reset`).then(reply => {
              if (!reply) return
              setEnabled(false)
              setByEmail(Boolean(reply.byEmail))
            }),
        )}
      {own && !active && !setup && (
        <div className="cms-two-factor__row">
          {button(text.twoFactorStart, () => void start())}
          {email.available &&
            !email.required &&
            button(chosen ? text.twoFactorSendCode : text.twoFactorStartEmail, () => void sendEmail())}
        </div>
      )}
      {own && !active && emailSent && (
        <div className="cms-two-factor__setup">
          <p role="status">{text.twoFactorEmailSent}</p>
          <div className="cms-two-factor__row">
            {codeInput}
            {button(chosen ? text.twoFactorStop : text.twoFactorConfirm, () => void finishEmail(), code.length !== 6)}
          </div>
        </div>
      )}
      {own && setup && (
        <div className="cms-two-factor__setup">
          <p>{text.twoFactorSteps}</p>
          <code>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code>
          <a href={setup.uri}>{text.twoFactorOpenApp}</a>
          <div className="cms-two-factor__row">
            {codeInput}
            {button(text.twoFactorConfirm, () => void finish('/api/users/totp/enable'), code.length !== 6)}
          </div>
        </div>
      )}
      {own && active && (
        <div className="cms-two-factor__row">
          {codeInput}
          {button(text.twoFactorStop, () => void finish('/api/users/totp/disable'), code.length !== 6)}
        </div>
      )}
      {state.error && (
        <p className="cms-two-factor__error" role="alert">
          {state.error}
        </p>
      )}
    </section>
  )
}
