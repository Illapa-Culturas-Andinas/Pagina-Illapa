import { APIError, type CollectionConfig, type FieldAccess } from 'payload'
import { assistantStrategy } from '../../assistant/delegation.ts'
import { type Account, adminField, isAdmin, ledArea, managesPeople, siteIds } from '../../shared/access.ts'
import { revokeKeysOnUserChange, revokeKeysOnUserDelete } from '../../shared/apiKeys.ts'
import { brandName } from '../../shared/brand.ts'
import { askSiteOnLogin } from '../../shared/activeSite.ts'
import { tracked, trackLogin } from '../../shared/activity.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { limitAttempts } from '../../shared/rateLimit.ts'
import { eligibleSites, fitArea } from './area.ts'
import { emailChangeEndpoints, emailFields, emailOnlyByLink } from './emailChange.ts'
import {
  assignPrincipal,
  createAccount,
  deleteAccount,
  protectAccounts,
  readAccount,
  updateAccount,
} from './hierarchy.ts'
import { discardPassword, invitationEndpoints, inviteAccount, ownPasswordOnly, passwordLink } from './invitation.ts'
import { checkMailDomain, requireMailboxProof } from './mailbox.ts'
import { noteMailboxProof, requireSecondStep, twoFactorEndpoints, twoFactorFields } from './twoFactor.ts'

const activity = tracked('users')
const minPasswordLength = 12

const asAccount = (user: unknown) => user as Account | null

/** Los sitios los reparte quien gestiona a la persona, nunca ella misma. */
const givesSites: FieldAccess = ({ req, id }) =>
  managesPeople(asAccount(req.user)) && (isAdmin(req.user) || String(req.user?.id) !== String(id))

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
    // El editor llega a su propia cuenta desde el avatar; aquí entran quienes gestionan a otras personas.
    hidden: ({ user }) => !managesPeople(user as unknown as Account | null),
    defaultColumns: ['name', 'email', 'role', 'area', 'emailVerifiedAt', 'sites'],
    listSearchableFields: ['name', 'email'],
    group: l('Administración', 'Administration', 'Administração'),
    components: { afterList: ['/admin/activity/ActivityPanel#ActivityPanel'] },
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    read: readAccount,
    create: createAccount,
    update: updateAccount,
    delete: deleteAccount,
    unlock: updateAccount,
  },
  hooks: {
    beforeOperation: [limitAttempts, noteMailboxProof, discardPassword],
    beforeLogin: [requireSecondStep],
    afterLogin: [trackLogin, askSiteOnLogin],
    afterChange: [...activity.afterChange, inviteAccount, revokeKeysOnUserChange],
    afterDelete: [...activity.afterDelete, revokeKeysOnUserDelete],
    // Contraseñas de 12 caracteres o más, al crear la cuenta y al cambiarla.
    beforeValidate: [
      ({ data, req }) => {
        if (typeof data?.password === 'string' && data.password.length < minPasswordLength)
          throw new APIError(say(req, errors.passwordLength(minPasswordLength)), 400)
        return data
      },
      fitArea,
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
        { value: 'lead', label: l('Jefe de área', 'Area manager', 'Chefe de área') },
        { value: 'editor', label: l('Editor', 'Editor', 'Editor') },
      ],
      // Nadie cambia su propio rol: lo hace otro administrador.
      access: { create: adminField, update: ({ req, id }) => isAdmin(req.user) && String(req.user?.id) !== String(id) },
      admin: {
        description: l(
          'Editor: crea y publica contenido. Jefe de área: además añade y gestiona a los editores de su área. Administrador global: gestiona toda la plataforma.',
          'Editor: creates and publishes content. Area manager: also adds and manages the editors of their area. Global administrator: manages the whole platform.',
          'Editor: cria e publica conteúdo. Chefe de área: também adiciona e gerencia os editores da sua área. Administrador global: gerencia toda a plataforma.',
        ),
      },
    },
    {
      name: 'area',
      label: l('Área', 'Area', 'Área'),
      type: 'relationship',
      relationTo: 'areas',
      index: true,
      access: { create: adminField, update: adminField },
      admin: {
        allowCreate: false,
        allowEdit: false,
        // Lo que da de alta un jefe es de su área: no tiene nada que elegir.
        condition: (data, _, { operation, user }) =>
          data?.role !== 'admin' && (operation === 'update' || isAdmin(asAccount(user))),
        description: l(
          'El grupo de la empresa al que pertenece. Decide en qué sitios puede trabajar y quién es su jefe.',
          'The company group this person belongs to. It decides which sites they can work on and who manages them.',
          'O grupo da empresa a que pertence. Decide em quais sites pode trabalhar e quem é o seu chefe.',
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
      access: { create: givesSites, update: givesSites },
      filterOptions: eligibleSites,
      admin: {
        // El jefe trabaja en todos los de su área; y si su área tiene uno solo, no hay nada que elegir.
        condition: (data, _, { user }) =>
          data?.role === 'editor' && !(ledArea(asAccount(user)) !== null && siteIds(asAccount(user)).length < 2),
        description: l(
          'Sitios donde esta persona puede trabajar. Si lo deja vacío, todos los de su área.',
          'Sites this person can work on. Leave it empty for every site of their area.',
          'Sites em que esta pessoa pode trabalhar. Se deixar vazio, todos os da sua área.',
        ),
      },
    },
    ...twoFactorFields,
    { name: 'history', type: 'ui', admin: { components: { Field: '/admin/activity/ActivityPanel#UserActivity' } } },
  ],
}
