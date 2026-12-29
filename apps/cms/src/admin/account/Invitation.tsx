import { readSmtp } from '@platform/kernel/smtp'
import type { UIFieldServerProps } from 'payload'
import { outranks } from '../../collections/users/hierarchy'
import { InviteOnCreate, SendLink } from './InvitationActions'

/**
 * En la ficha de una cuenta: al crearla, explica que su dueño recibirá un enlace (y retira los campos de
 * contraseña); en la de otra persona, ofrece enviarle uno nuevo. Sin servidor de correo no aparece.
 */
export function Invitation({ data, id, operation, user }: UIFieldServerProps) {
  if (!readSmtp() || !user) return null
  if (operation === 'create') return <InviteOnCreate />
  const target = { id: id ?? '', role: data?.role as 'admin' | 'editor' }
  if (!id || String(user.id) === String(id) || !outranks(user, target)) return null
  return <SendLink id={String(id)} pending={!data?.emailVerifiedAt} />
}
