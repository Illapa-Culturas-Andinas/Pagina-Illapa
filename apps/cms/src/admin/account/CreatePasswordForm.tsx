'use client'
import { useTranslation } from '@payloadcms/ui'
import Link from 'next/link'
import { type FormEvent, useEffect, useState } from 'react'
import { messagesFor } from '../shared/messages'

// Debe coincidir con `minPasswordLength` de collections/users/index.ts.
const minLength = 12

/** `change`: el enlace confirma un correo nuevo; `current`: hay que escribir también la contraseña actual. */
type Account = { email: string; name?: string; change?: boolean; current?: boolean }
type State = { step: 'loading' | 'form' | 'saving' | 'done' | 'expired'; error?: string }

export function CreatePasswordForm() {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const [token, setToken] = useState('')
  const [account, setAccount] = useState<Account | null>(null)
  const [password, setPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [current, setCurrent] = useState('')
  const [visible, setVisible] = useState(false)
  const [state, setState] = useState<State>({ step: 'loading' })

  // Sin cookies: si en este navegador hay otra sesión abierta, no interviene.
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`/api/users/${path}`, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'Accept-Language': i18n.language },
      body: JSON.stringify(body),
    })
    const reply = await response.json().catch(() => null)
    return { ok: response.ok, status: response.status, reply }
  }

  useEffect(() => {
    const found = location.hash.slice(1)
    setToken(found)
    post('password/check', { token: found })
      .then(({ ok, reply, status }) => {
        if (ok) setAccount(reply as Account)
        setState(ok ? { step: 'form' } : { step: 'expired', error: status === 410 ? undefined : text.passwordFailed })
      })
      .catch(() => setState({ step: 'expired', error: text.passwordFailed }))
    // Solo al abrir el enlace.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save(event: FormEvent) {
    event.preventDefault()
    if (password.length < minLength) return setState({ step: 'form', error: text.passwordRule })
    if (password !== repeated) return setState({ step: 'form', error: text.passwordMismatch })
    setState({ step: 'saving' })
    const result = await post('password/set', { token, password, current }).catch(() => null)
    if (result?.status === 410) return setState({ step: 'expired' })
    if (!result?.ok)
      return setState({ step: 'form', error: result?.reply?.errors?.[0]?.message ?? text.passwordFailed })
    // Si había otra cuenta abierta en este navegador, se cierra: ahora entra la nueva.
    await fetch('/api/users/logout', { method: 'POST', credentials: 'include' }).catch(() => null)
    history.replaceState(null, '', location.pathname)
    setState({ step: 'done' })
  }

  if (state.step === 'loading') return <p role="status">{text.passwordLoading}</p>
  if (state.step === 'expired')
    return (
      <>
        <h1>{text.passwordExpiredTitle}</h1>
        <p role="alert">{state.error ?? text.passwordExpired}</p>
        <Link className="btn btn--style-secondary btn--size-medium" href="/admin/forgot" prefetch={false}>
          {text.passwordAskLink}
        </Link>
      </>
    )
  if (state.step === 'done')
    return (
      <>
        <h1>{text.passwordDoneTitle}</h1>
        <p role="status">{text.passwordDone}</p>
        <Link className="btn btn--style-primary btn--size-large" href="/admin/login" prefetch={false}>
          {text.passwordSignIn}
        </Link>
      </>
    )
  const lead = account?.change ? text.passwordChangeLead : text.passwordLead
  const input = (
    id: string,
    label: string,
    value: string,
    change: (value: string) => void,
    autoComplete = 'new-password',
  ) => (
    <label htmlFor={id}>
      {label}
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        required
        value={value}
        onChange={event => change(event.target.value)}
        aria-describedby="cms-password-rule"
      />
    </label>
  )
  return (
    <form onSubmit={event => void save(event)} noValidate>
      <h1>{account?.change ? text.passwordChangeTitle : text.passwordTitle}</h1>
      <p>{account?.name ? `${text.welcome}, ${account.name}. ${lead}` : lead}</p>
      <label htmlFor="cms-password-email">
        {text.passwordEmail}
        <input id="cms-password-email" type="email" autoComplete="username" readOnly value={account?.email ?? ''} />
      </label>
      {account?.current && input('cms-password-current', text.passwordCurrent, current, setCurrent, 'current-password')}
      {input('cms-password-new', text.passwordNew, password, setPassword)}
      {input('cms-password-repeat', text.passwordRepeat, repeated, setRepeated)}
      <p id="cms-password-rule">{text.passwordRule}</p>
      <label className="cms-create-password__show">
        <input type="checkbox" checked={visible} onChange={event => setVisible(event.target.checked)} />
        {text.passwordShow}
      </label>
      {state.error && (
        <p className="cms-two-factor__error" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="btn btn--style-primary btn--size-large" disabled={state.step === 'saving'}>
        {text.passwordSave}
      </button>
    </form>
  )
}
