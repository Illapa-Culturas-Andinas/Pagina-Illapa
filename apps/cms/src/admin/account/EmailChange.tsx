import { readSmtp } from '@platform/kernel/smtp'
import type { UIFieldServerProps } from 'payload'
import { type Account, outranks } from '../../shared/access'
import { EmailChangeForm } from './EmailChangeForm'

/** Correo que falta confirmar, si su enlace sigue vigente. */
const waiting = (data: UIFieldServerProps['data']) =>
  data?.pendingEmail && Date.parse(String(data.pendingEmailUntil)) > Date.now() ? String(data.pendingEmail) : ''

/**
 * En la ficha de una cuenta en uso, la propia o la de otra persona: cambiar su correo con un enlace
 * (collections/users/emailChange.ts). El de una cuenta sin estrenar se corrige en su campo.
 */
export function EmailChange({ data, id, operation, user }: UIFieldServerProps) {
  if (!readSmtp() || !user || !id || operation === 'create') return null
  const own = String(user.id) === String(id)
  if (!own && !(data?.emailVerifiedAt && outranks(user, data as Account))) return null
  return <EmailChangeForm id={String(id)} own={own} byApp={Boolean(data?.totpEnabled)} pending={waiting(data)} />
}
