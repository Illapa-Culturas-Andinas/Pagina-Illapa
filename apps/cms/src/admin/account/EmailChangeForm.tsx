'use client'
import { useTranslation } from '@payloadcms/ui'
import { useState } from 'react'
import { messagesFor } from '../shared/messages'

type Props = { id: string; own: boolean; byApp: boolean; pending: string }

/** Está dentro del formulario de la ficha: sus campos no llevan `name` y Intro no guarda la cuenta. */
export function EmailChangeForm({ id, own, byApp, pending }: Props) {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const [waiting, setWaiting] = useState(pending)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)
  const [state, setState] = useState<{ busy?: boolean; done?: string; error?: string }>({})
  const askCode = own && (byApp || codeSent)

  async function post(path: string, body: unknown = {}) {
    setState({ busy: true })
    const response = await fetch(`/api/users/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': i18n.language },
      body: JSON.stringify(body),
    }).catch(() => null)
    const reply = (await response?.json().catch(() => null)) as { errors?: { message: string }[] } | null
    setState(response?.ok ? {} : { error: reply?.errors?.[0]?.message ?? text.passwordFailed })
    return Boolean(response?.ok)
  }
  async function next() {
    if (!email.trim()) return
    if (own && !askCode) return setCodeSent(await post('email-code/send'))
    if (!(await post(`${id}/email`, { email, code }))) return
    setWaiting(email.trim().toLowerCase())
    setEmail('')
    setCode('')
    setCodeSent(false)
    setState({ done: text.emailChangeSent })
  }
  async function cancel() {
    if (!(await post(`${id}/email/cancel`))) return
    setWaiting('')
    setState({ done: text.emailChangeCanceled })
  }
  const field = (name: string, label: string, value: string, change: (value: string) => void, more: object) => (
    <label htmlFor={`cms-email-change-${name}`}>
      {label}
      <input
        id={`cms-email-change-${name}`}
        value={value}
        onChange={event => change(event.target.value)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          void next()
        }}
        {...more}
      />
    </label>
  )
  const button = (label: string, run: () => Promise<void>) => (
    <button
      type="button"
      className="btn btn--style-secondary btn--size-small"
      disabled={state.busy}
      onClick={() => void run()}
    >
      {label}
    </button>
  )
  return (
    <section className="cms-invitation cms-email-change" aria-labelledby="cms-email-change-title">
      <h2 id="cms-email-change-title">{text.emailChangeTitle}</h2>
      {waiting ? (
        <>
          <p>
            {text.emailChangePending} <strong>{waiting}</strong>
          </p>
          {button(text.emailChangeCancel, cancel)}
        </>
      ) : (
        <>
          <p>{own ? text.emailChangeOwn : text.emailChangeOther}</p>
          {field('new', text.emailChangeNew, email, setEmail, { type: 'email', autoComplete: 'off' })}
          {askCode &&
            field('code', byApp ? text.emailChangeCodeApp : text.emailChangeCodeMail, code, setCode, {
              inputMode: 'numeric',
              autoComplete: 'one-time-code',
              maxLength: 6,
            })}
          {button(own && !askCode ? text.emailChangeSendCode : text.emailChangeSend, next)}
        </>
      )}
      {state.done && <p role="status">{state.done}</p>}
      {state.error && (
        <p className="cms-two-factor__error" role="alert">
          {state.error}
        </p>
      )}
    </section>
  )
}
