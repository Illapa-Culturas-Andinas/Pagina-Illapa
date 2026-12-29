import { MinimalTemplate } from '@payloadcms/next/templates'
import { Logo } from '../shared/Brand'
import { CreatePasswordForm } from './CreatePasswordForm'

/** Página pública a la que lleva el enlace del correo: aquí cada persona crea su contraseña. */
export function CreatePasswordView() {
  return (
    <MinimalTemplate className="cms-create-password">
      <Logo />
      <CreatePasswordForm />
    </MinimalTemplate>
  )
}
