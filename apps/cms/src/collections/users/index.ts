import { APIError, type CollectionConfig, type PayloadRequest } from 'payload'
import { assistantStrategy } from '../../assistant/delegation.ts'
import { adminField, adminOnly, isAdmin, selfOrAdmin } from '../../shared/access.ts'
import { brandName, cmsPublicUrl } from '../../shared/brand.ts'
import { tracked, trackLogin } from '../../shared/activity.ts'
import { errors } from '../../shared/errors.ts'
import { l, say } from '../../shared/i18n.ts'
import { limitAttempts } from '../../shared/rateLimit.ts'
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
        const link = `${cmsPublicUrl()}/admin/reset/${args?.token}`
        return `<p>Para elegir una contraseña nueva, abra este enlace (caduca en una hora):</p><p><a href="${link}">${link}</a></p><p>To choose a new password, open the link above (it expires in one hour).</p><p>Para escolher uma nova senha, abra o link acima (expira em uma hora).</p><p>Si no lo solicitó, ignore este mensaje.</p>`
      },
    },
  },
  endpoints: twoFactorEndpoints,
  admin: {
    useAsTitle: 'email',
    // El editor llega a su propia cuenta desde el avatar; la gestión de usuarios es del administrador.
    hidden: ({ user }) => !isAdmin(user as Parameters<typeof isAdmin>[0]),
    defaultColumns: ['name', 'email', 'role', 'sites', 'updatedAt'],
    listSearchableFields: ['name', 'email'],
    group: l('Administración', 'Administration', 'Administração'),
    components: { afterList: ['/admin/activity/ActivityPanel#ActivityPanel'] },
  },
  access: {
    admin: ({ req }) => Boolean(req.user),
    read: selfOrAdmin,
    create: adminOnly,
    update: selfOrAdmin,
    delete: adminOnly,
  },
  hooks: {
    beforeOperation: [limitAttempts, noteMailboxProof],
    beforeLogin: [requireSecondStep],
    afterLogin: [trackLogin],
    afterChange: activity.afterChange,
    afterDelete: activity.afterDelete,
    // La plataforma nunca se queda sin administrador.
    // Contraseñas de 12 caracteres o más, al crear la cuenta y al cambiarla.
    beforeValidate: [
      ({ data, req }) => {
        if (typeof data?.password === 'string' && data.password.length < minPasswordLength)
          throw new APIError(say(req, errors.passwordLength(minPasswordLength)), 400)
        return data
      },
    ],
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        if (operation === 'update' && originalDoc?.role === 'admin' && data.role && data.role !== 'admin')
          await requireAnotherAdmin(req, originalDoc.id)
        return data
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        if (String(req.user?.id) === String(id)) throw new APIError(say(req, errors.ownAccount), 403)
        const target = await req.payload.findByID({
          collection: 'users',
          id,
          req,
          overrideAccess: true,
          depth: 0,
          disableErrors: true,
        })
        if (target?.role === 'admin') await requireAnotherAdmin(req, id)
      },
    ],
  },
  fields: [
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
          'El administrador gestiona toda la plataforma. El editor crea y publica contenido en los sitios que tenga asignados.',
          'Administrators manage the whole platform. Editors create and publish content on their assigned sites.',
          'O administrador gerencia toda a plataforma. O editor cria e publica conteúdo nos sites atribuídos.',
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

async function requireAnotherAdmin(req: PayloadRequest, id: number | string) {
  const { totalDocs } = await req.payload.count({
    collection: 'users',
    req,
    overrideAccess: true,
    where: { and: [{ role: { equals: 'admin' } }, { id: { not_equals: id } }] },
  })
  if (!totalDocs) throw new APIError(say(req, errors.lastAdmin), 409)
}
