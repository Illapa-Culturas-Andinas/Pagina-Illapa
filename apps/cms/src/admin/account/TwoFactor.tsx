'use client'
import { useAuth, useDocumentInfo, useFormFields, useTranslation } from '@payloadcms/ui'
import { useState } from 'react'
import { messagesFor } from '../shared/messages'

type Setup = { secret: string; uri: string }
type Reply = { enabled?: boolean; secret?: string; uri?: string; errors?: { message: string }[] }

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
 * Verificación en dos pasos, en la ficha de la cuenta. Cada persona activa o desactiva la suya;
 * un administrador puede restablecer la de otra cuenta, sin ver nunca su clave.
 */
export function TwoFactor() {
  const { id } = useDocumentInfo()
  const { user } = useAuth()
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const saved = useFormFields(([fields]) => Boolean(fields.totpEnabled?.value))
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [setup, setSetup] = useState<Setup | null>(null)
  const [code, setCode] = useState('')
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({})

  if (!id || !user) return null
  const own = String(user.id) === String(id)
  const active = enabled ?? saved
  if (!own && (user.role !== 'admin' || !active)) return null

  async function run(path: string, body?: unknown) {
    setState({ busy: true })
    const reply = await post(path, body)
    setState(reply.ok ? {} : { error: reply.body?.errors?.[0]?.message ?? text.twoFactorFailed })
    return reply.ok ? reply.body : null
  }
  const start = async () => {
    const reply = await run('/api/users/totp/setup')
    if (reply?.secret && reply.uri) setSetup({ secret: reply.secret, uri: reply.uri })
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
      <p>{active ? text.twoFactorOn : text.twoFactorOff}</p>
      {!own &&
        button(
          text.twoFactorReset,
          () => void run(`/api/users/${id}/totp/reset`).then(reply => reply && setEnabled(false)),
        )}
      {own && !active && !setup && button(text.twoFactorStart, () => void start())}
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
