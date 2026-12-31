import { readSmtp } from '@platform/kernel/smtp'
import type { UIFieldServerProps } from 'payload'
import { type Account, outranks } from '../../shared/access'
import { InviteOnCreate, SendLink } from './InvitationActions'

/**
 * En la ficha de una cuenta: al crearla, explica que su dueño recibirá un enlace (y retira los campos de
 * contraseña); en la de otra persona, ofrece enviarle uno nuevo. Sin servidor de correo no aparece.
 */
export function Invitation({ data, id, operation, user }: UIFieldServerProps) {
  if (!readSmtp() || !user) return null
  if (operation === 'create') return <InviteOnCreate />
  if (!id || String(user.id) === String(id) || !outranks(user, data as Account)) return null
  return <SendLink id={String(id)} pending={!data?.emailVerifiedAt} />
}
