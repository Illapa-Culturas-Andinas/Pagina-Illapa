import { randomBytes } from 'node:crypto'
import { SharedLimiter } from '@platform/kernel/rate-limit'
import { readSmtp } from '@platform/kernel/smtp'
import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionBeforeOperationHook,
  type CollectionBeforeValidateHook,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'
import { brandName, cmsPublicUrl } from '../../shared/brand.ts'
import { errors } from '../../shared/errors.ts'
import { json } from '../../shared/http.ts'
import { say } from '../../shared/i18n.ts'
import { clientKey, withinLimit } from '../../shared/rateLimit.ts'
import { outranks } from './hierarchy.ts'

/**
 * Cada persona crea su contraseña. Quien da de alta una cuenta solo escribe su nombre, su correo y su
 * rol: a ese buzón llega un enlace a un formulario (`/admin/crear-contrasena`) donde su dueño la elige.
 * Nadie más la conoce ni puede escribirla. Sin servidor de correo no hay invitación posible: entonces
 * el administrador pone la contraseña, como antes.
 */
export const invitationHours = 72
export const passwordPath = '/crear-contrasena'

/** El permiso viaja tras la almohadilla: el navegador no lo envía al servidor y no queda en sus registros. */
export const passwordLink = (token: unknown) => `${cmsPublicUrl()}/admin${passwordPath}#${token}`

const randomPassword = () => randomBytes(32).toString('base64url')

/** La hace una persona desde el panel o la API, y el enlace se puede enviar. */
const byPerson = (req: PayloadRequest) => Boolean(req.user && req.payloadAPI !== 'local' && readSmtp())

const isOther = (req: PayloadRequest, id: unknown) => String(req.user?.id) !== String(id)

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`)

type Invited = { id: number | string; email: string; name?: string | null; emailVerifiedAt?: string | null }

/** Envía un enlace nuevo; el anterior deja de valer. */
export async function invite(payload: Payload, user: Invited, req?: PayloadRequest) {
  const token = randomBytes(24).toString('hex')
  await payload.db.updateOne({
    collection: 'users',
    id: user.id,
    data: {
      resetPasswordToken: token,
      resetPasswordExpiration: new Date(Date.now() + invitationHours * 3_600_000).toISOString(),
    },
    req,
  })
  const link = passwordLink(token)
  const text = errors.invitation(user.name?.trim() || user.email, brandName(), invitationHours, !user.emailVerifiedAt)
  const [hello, action, note] = [text.hello, text.action, text.note].map(label => say(req, label))
  try {
    await payload.sendEmail({
      to: user.email,
      subject: say(req, text.subject),
      text: `${hello}\n\n${action}:\n${link}\n\n${note}`,
      html: `<p>${escapeHtml(hello)}</p><p><a href="${link}" style="display:inline-block;padding:12px 20px;border-radius:6px;background:#1f2937;color:#fff;text-decoration:none">${escapeHtml(action)}</a></p><p style="word-break:break-all">${link}</p><p>${escapeHtml(note)}</p>`,
    })
  } catch (error) {
    payload.logger.error({ err: error, msg: '[usuarios] no se pudo enviar la invitación' })
    throw new APIError(say(req, errors.invitationNotSent), 503)
  }
}

/** Alta: se descarta la contraseña que llegue y la cuenta nace con una al azar que nadie conoce. */
export const discardPassword: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation === 'create' && byPerson(req)) Object.assign(args.data, { password: randomPassword() })
  return args
}

/** Nadie escribe la contraseña de otra persona: se le envía un enlace. */
export const ownPasswordOnly: CollectionBeforeValidateHook = ({ data, operation, originalDoc, req }) => {
  if (operation === 'update' && originalDoc && data?.password && byPerson(req) && isOther(req, originalDoc.id))
    throw new APIError(say(req, errors.passwordIsPersonal), 403)
  return data
}

/** Tras el alta, o si se corrige el correo de otra persona. Si el mensaje no sale, el cambio no se guarda. */
export const inviteAccount: CollectionAfterChangeHook = async ({ doc, operation, previousDoc, req }) => {
  if (!byPerson(req)) return doc
  const corrected = operation === 'update' && previousDoc?.email !== doc.email && isOther(req, doc.id)
  if (operation === 'create' || corrected) await invite(req.payload, doc, req)
  return doc
}

const bodyOf = async (req: PayloadRequest) => {
  const body = (await req.json?.().catch(() => null)) as { token?: unknown; password?: unknown } | null
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  return { token: text(body?.token), password: text(body?.password) }
}

let resendLimiter: SharedLimiter | undefined

/** POST /api/users/:id/invite — envía otro enlace a una cuenta que depende de quien lo pide. */
const resend: Endpoint = {
  path: '/:id/invite',
  method: 'post',
  handler: async req => {
    if (!req.user) throw new APIError(say(req, errors.signIn), 401)
    if (!readSmtp()) throw new APIError(say(req, errors.invitationNotSent), 503)
    const id = String(req.routeParams?.id ?? '')
    const target = await req.payload.findByID({
      collection: 'users',
      id,
      req,
      overrideAccess: true,
      depth: 0,
      disableErrors: true,
    })
    if (!target || !isOther(req, id) || !outranks(req.user, target))
      throw new APIError(say(req, errors.inviteDenied), 403)
    resendLimiter ??= new SharedLimiter({
      limit: 5,
      windowMs: 60 * 60_000,
      table: 'rate_limit_windows',
      query: (text, values) => req.payload.db.pool.query(text, values),
    })
    if (!(await resendLimiter.allow(`invite:${id}`))) throw new APIError(say(req, errors.tooManyAttempts), 429)
    await invite(req.payload, target, req)
    return json({ sent: true })
  },
}

/** POST /api/users/password/check { token } — a quién pertenece el enlace, para mostrarlo en el formulario. */
const check: Endpoint = {
  path: '/password/check',
  method: 'post',
  handler: async req => {
    if (!withinLimit(`password:${clientKey(req.headers)}`, 60))
      throw new APIError(say(req, errors.tooManyAttempts), 429)
    const { token } = await bodyOf(req)
    const { docs } = token
      ? await req.payload.find({
          collection: 'users',
          where: {
            resetPasswordToken: { equals: token },
            resetPasswordExpiration: { greater_than: new Date().toISOString() },
          },
          limit: 1,
          depth: 0,
          overrideAccess: true,
          showHiddenFields: true,
          req,
        })
      : { docs: [] }
    if (!docs[0]) throw new APIError(say(req, errors.linkExpired), 410)
    return json({ email: docs[0].email, name: docs[0].name })
  },
}

/**
 * POST /api/users/password/set { token, password } — guarda la contraseña, y nada más: no abre sesión. Se
 * entra después por la pantalla de acceso, con el código de los dos pasos.
 */
const set: Endpoint = {
  path: '/password/set',
  method: 'post',
  handler: async req => {
    const { token, password } = await bodyOf(req)
    if (!token) throw new APIError(say(req, errors.linkExpired), 410)
    req.context.passwordOnly = true
    try {
      const { user } = await req.payload.resetPassword({
        collection: 'users',
        data: { token, password },
        overrideAccess: true,
        req,
      })
      // Payload abre una sesión al cambiar la contraseña; aquí no se entrega a nadie.
      await req.payload.db.updateOne({ collection: 'users', id: Number(user.id), data: { sessions: [] } })
    } catch (error) {
      if ((error as { status?: number }).status === 403) throw new APIError(say(req, errors.linkExpired), 410)
      throw error
    }
    return json({ saved: true })
  },
}

export const invitationEndpoints: Endpoint[] = [resend, check, set]
