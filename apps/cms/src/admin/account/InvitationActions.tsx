'use client'
import { useField, useTranslation } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { messagesFor } from '../shared/messages'

/**
 * Payload exige una contraseña en su formulario de alta. Se rellena sola y se oculta (panel.css): el
 * servidor la descarta y pone otra al azar (collections/users/invitation.ts).
 */
export function InviteOnCreate() {
  const text = messagesFor(useTranslation().i18n.language)
  const { value, setValue } = useField<string>({ path: 'password' })
  const { value: repeated, setValue: setRepeated } = useField<string>({ path: 'confirm-password' })
  useEffect(() => {
    if (value && repeated === value) return
    // En el siguiente ciclo: al abrirse, el formulario de Payload restablece sus campos después de este efecto.
    const timer = setTimeout(() => {
      const filler = value || crypto.getRandomValues(new Uint32Array(6)).join('-')
      setValue(filler)
      setRepeated(filler)
    })
    return () => clearTimeout(timer)
  }, [value, repeated, setValue, setRepeated])
  return <p className="cms-invitation cms-invitation--new">{text.inviteOnCreate}</p>
}

export function SendLink({ id, pending }: { id: string; pending: boolean }) {
  const { i18n } = useTranslation()
  const text = messagesFor(i18n.language)
  const [state, setState] = useState<{ busy?: boolean; sent?: boolean; error?: string }>({})

  async function send() {
    setState({ busy: true })
    const response = await fetch(`/api/users/${id}/invite`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Accept-Language': i18n.language },
    }).catch(() => null)
    const body = (await response?.json().catch(() => null)) as { errors?: { message: string }[] } | null
    setState(response?.ok ? { sent: true } : { error: body?.errors?.[0]?.message ?? text.passwordFailed })
  }

  return (
    <section className="cms-invitation cms-invitation--other">
      <p>{pending ? text.invitePending : text.inviteDone}</p>
      <button
        type="button"
        className="btn btn--style-secondary btn--size-small"
        disabled={state.busy || state.sent}
        onClick={() => void send()}
      >
        {pending ? text.inviteAgain : text.inviteNewPassword}
      </button>
      {state.sent && <p role="status">{text.inviteSent}</p>}
      {state.error && (
        <p className="cms-two-factor__error" role="alert">
          {state.error}
        </p>
      )}
    </section>
  )
}
