import { APIError, type CollectionConfig } from 'payload'
import { assistantStrategy } from '../../assistant/delegation.ts'
import { adminField, adminOnly, isAdmin, selfOrAdmin } from '../../shared/access.ts'
import { revokeKeysOnUserChange, revokeKeysOnUserDelete } from '../../shared/apiKeys.ts'
import { brandName } from '../../shared/brand.ts'
import { tracked, trackLogin } from '../../shared/activity.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { limitAttempts } from '../../shared/rateLimit.ts'
import { emailChangeEndpoints, emailFields, emailOnlyByLink } from './emailChange.ts'
import { assignPrincipal, deleteAccount, protectAccounts, updateAccount } from './hierarchy.ts'
import { discardPassword, invitationEndpoints, inviteAccount, ownPasswordOnly, passwordLink } from './invitation.ts'
import { checkMailDomain, requireMailboxProof } from './mailbox.ts'
import { noteMailboxProof, requireSecondStep, twoFactorEndpoints, twoFactorFields } from './twoFactor.ts'

const activity = tracked('users')
const minPasswordLength = 12

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: l('Usuario', 'User', 'Usuário'), plural: l('Usuarios', 'Users', 'Usuários') },
  auth: {
    useSessions: true,
    // El asistente de contenidos se identifica con un permiso de minutos, nunca con la sesión.
    strategies: [assistantStrategy],
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000,
    // Con HTTPS, la cookie de sesión solo viaja cifrada y nunca en peticiones de otros sitios.
    cookies: { secure: (process.env.CMS_PUBLIC_URL ?? '').startsWith('https://'), sameSite: 'Lax' },
    // «¿Olvidó su contraseña?»: enlace de un solo uso, válido una hora, a la dirección pública del CMS.
    forgotPassword: {
      generateEmailSubject: () => `${brandName()} · restablecer contraseña / reset password / redefinir senha`,
      generateEmailHTML: args => {
        const link = passwordLink(args?.token)
        return `<p>Para elegir una contraseña nueva, abra este enlace (caduca en una hora):</p><p><a href="${link}">${link}</a></p><p>To choose a new password, open the link above (it expires in one hour).</p><p>Para escolher uma nova senha, abra o link acima (expira em uma hora).</p><p>Si no lo solicitó, ignore este mensaje.</p>`
      },
    },
  },
  endpoints: [...twoFactorEndpoints, ...invitationEndpoints, ...emailChangeEndpoints],
  admin: {
    useAsTitle: 'email',
    // El editor llega a su propia cuenta desde el avatar; la gestión de usuarios es del administrador.
    hidden: ({ user }) => !isAdmin(user as Parameters<typeof isAdmin>[0]),
    defaultColumns: ['name', 'email', 'role', 'principal', 'emailVerifiedAt', 'sites'],
    listSearchableFields: ['name', 'email'],
    group: l('Administración', 'Administration', 'Administração'),
    components: { afterList: ['/admin/activity/ActivityPanel#ActivityPanel'] },
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    read: selfOrAdmin,
    create: adminOnly,
    update: updateAccount,
    delete: deleteAccount,
    unlock: updateAccount,
  },
  hooks: {
    beforeOperation: [limitAttempts, noteMailboxProof, discardPassword],
    beforeLogin: [requireSecondStep],
    afterLogin: [trackLogin],
    afterChange: [...activity.afterChange, inviteAccount, revokeKeysOnUserChange],
    afterDelete: [...activity.afterDelete, revokeKeysOnUserDelete],
    // Contraseñas de 12 caracteres o más, al crear la cuenta y al cambiarla.
    beforeValidate: [
      ({ data, req }) => {
        if (typeof data?.password === 'string' && data.password.length < minPasswordLength)
          throw new APIError(say(req, errors.passwordLength(minPasswordLength)), 400)
        return data
      },
      ownPasswordOnly,
      emailOnlyByLink,
      checkMailDomain(),
    ],
    beforeChange: [assignPrincipal, requireMailboxProof],
    beforeDelete: [protectAccounts],
  },
  fields: [
    { name: 'invitation', type: 'ui', admin: { components: { Field: '/admin/account/Invitation#Invitation' } } },
    ...emailFields,
    { name: 'emailChange', type: 'ui', admin: { components: { Field: '/admin/account/EmailChange#EmailChange' } } },
    { name: 'name', label: l('Nombre', 'Name', 'Nome'), type: 'text', required: true },
    {
      name: 'role',
      label: l('Rol', 'Role', 'Função'),
      type: 'select',
      required: true,
      defaultValue: 'editor',
      saveToJWT: true,
      options: [
        { value: 'admin', label: l('Administrador global', 'Global administrator', 'Administrador global') },
        { value: 'editor', label: l('Editor', 'Editor', 'Editor') },
      ],
      // Nadie cambia su propio rol: lo hace otro administrador.
      access: { create: adminField, update: ({ req, id }) => isAdmin(req.user) && String(req.user?.id) !== String(id) },
      admin: {
        description: l(
          'El administrador gestiona toda la plataforma; a otro administrador solo lo modifica o elimina el principal. El editor crea y publica contenido en los sitios que tenga asignados.',
          'Administrators manage the whole platform; only the main administrator can change or delete another one. Editors create and publish content on their assigned sites.',
          'O administrador gerencia toda a plataforma; só o principal altera ou exclui outro administrador. O editor cria e publica conteúdo nos sites atribuídos.',
        ),
      },
    },
    {
      name: 'principal',
      label: l('Administrador principal', 'Main administrator', 'Administrador principal'),
      type: 'checkbox',
      defaultValue: false,
      // Nadie lo concede ni lo quita desde el panel (ver hierarchy.ts).
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        condition: data => Boolean(data?.principal),
        description: l(
          'Es la única cuenta que gestiona a los demás administradores. Nadie puede eliminarla.',
          'The only account that manages the other administrators. Nobody can delete it.',
          'É a única conta que gerencia os demais administradores. Ninguém pode excluí-la.',
        ),
      },
    },
    // El valor de PRINCIPAL_ADMIN_EMAIL que lo nombró: solo se vuelve a aplicar si cambia (ver hierarchy.ts).
    {
      name: 'principalSource',
      type: 'text',
      access: { read: () => false, create: () => false, update: () => false },
      admin: { hidden: true },
    },
    {
      name: 'emailVerifiedAt',
      label: l('Correo validado', 'Email verified', 'E-mail validado'),
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: {
        readOnly: true,
        condition: (_, __, { operation }) => operation === 'update',
        date: { pickerAppearance: 'dayAndTime' },
        description: l(
          'Cuándo demostró esta persona que el buzón es suyo, con el enlace o un código que le llegó. Vacío: aún no lo ha hecho.',
          'When this person proved the mailbox is theirs, with a link or code sent to it. Empty: not yet.',
          'Quando esta pessoa provou que a caixa é sua, com o link ou um código que recebeu. Vazio: ainda não o fez.',
        ),
      },
    },
    {
      name: 'sites',
      label: l('Sitios', 'Sites', 'Sites'),
      type: 'relationship',
      relationTo: 'sites',
      hasMany: true,
      saveToJWT: true,
      access: { create: adminField, update: adminField },
      admin: {
        condition: data => data?.role !== 'admin',
        description: l(
          'Sitios donde este editor puede trabajar.',
          'Sites this editor can work on.',
          'Sites em que este editor pode trabalhar.',
        ),
      },
    },
    ...twoFactorFields,
    { name: 'history', type: 'ui', admin: { components: { Field: '/admin/activity/ActivityPanel#UserActivity' } } },
  ],
}
