import { createHash, randomBytes } from 'node:crypto'
import { SharedLimiter } from '@platform/kernel/rate-limit'
import { readSmtp } from '@platform/kernel/smtp'
import {
  APIError,
  type CollectionBeforeValidateHook,
  type Endpoint,
  type Field,
  type FieldAccess,
  type PayloadRequest,
} from 'payload'
import { brandName } from '../../shared/brand.ts'
import { outranks } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { json } from '../../shared/http.ts'
import { say } from '../../shared/i18n.ts'
import { unseal, verifyTotp } from '../../shared/totp.ts'
import { checkCode } from './emailCode.ts'
import { passwordLink, sendMessage, writeAccount } from './invitation.ts'
import { changesEmail, receivesMail } from './mailbox.ts'

/**
 * Cambio del correo de una cuenta en uso. El correo es la llave de la cuenta (ahí llegan sus códigos y
 * sus enlaces), así que no se sustituye al escribirlo: queda pendiente y el actual sigue valiendo hasta
 * que alguien abre el enlace enviado al nuevo y crea allí su contraseña.
 *   - Quien cambia el suyo lo pide con un código (una sesión abierta no basta) y lo confirma con su
 *     contraseña actual: si se equivocó de dirección, a quien reciba el enlace no le sirve.
 *   - El correo anterior recibe un aviso al pedirlo y otro al completarse, que cierra todas las sesiones.
 * El de una cuenta que nadie ha estrenado se corrige en su ficha y sale otra invitación (invitation.ts).
 */
export const emailChangeHours = 24

const hidden = () => false
const internal = { access: { read: hidden, create: hidden, update: hidden }, admin: { hidden: true } } as const

const isSelf = (req: PayloadRequest, id: unknown) => String(req.user?.id) === String(id)

type InUse = { id: number | string; emailVerifiedAt?: string | null }
/** Si el correo de esa cuenta solo cambia con el enlace. Sin servidor de correo se escribe en la ficha. */
const needsLink = (req: PayloadRequest, target: Partial<InUse> | undefined, id: unknown = target?.id) =>
  Boolean(readSmtp() && (isSelf(req, id) || target?.emailVerifiedAt))

const mayWriteEmail: FieldAccess<InUse> = ({ req, id, doc }) => !needsLink(req, doc, id)

export const emailFields: Field[] = [
  { name: 'email', type: 'email', required: true, unique: true, access: { update: mayWriteEmail } },
  {
    name: 'pendingEmail',
    type: 'email',
    access: { create: hidden, update: hidden },
    admin: { hidden: true },
  },
  { name: 'pendingEmailUntil', type: 'date', access: { create: hidden, update: hidden }, admin: { hidden: true } },
  // Huella del permiso del enlace, nunca el permiso.
  { name: 'pendingEmailToken', type: 'text', index: true, ...internal },
  /** Si lo pidió su dueño: entonces se confirma con la contraseña actual. */
  { name: 'pendingEmailOwn', type: 'checkbox', defaultValue: false, ...internal },
]

/** Lo mismo que `mayWriteEmail`, por si la API no conociera la cuenta al resolver los permisos. */
export const emailOnlyByLink: CollectionBeforeValidateHook = ({ data, operation, originalDoc, req }) => {
  const byPerson = req.user && req.payloadAPI !== 'local'
  if (
    operation === 'update' &&
    originalDoc &&
    byPerson &&
    changesEmail(data, originalDoc) &&
    needsLink(req, originalDoc)
  )
    throw new APIError(say(req, errors.emailByLink), 403)
  return data
}

export const noPendingEmail = {
  pendingEmail: null,
  pendingEmailUntil: null,
  pendingEmailToken: null,
  pendingEmailOwn: false,
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex')

let limiter: SharedLimiter | undefined

async function targetOf(req: PayloadRequest) {
  if (!req.user) throw new APIError(say(req, errors.signIn), 401)
  const id = String(req.routeParams?.id ?? '')
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    req,
    overrideAccess: true,
    depth: 0,
    disableErrors: true,
  })
  if (!target || !(isSelf(req, id) || outranks(req.user, target)))
    throw new APIError(say(req, errors.emailChangeDenied), 403)
  return target
}

/** Aviso al correo que deja de usarse. Si no sale, el cambio sigue: ese buzón puede ser el que se perdió. */
async function warn(req: PayloadRequest, to: string, message: ReturnType<typeof errors.emailChangeNotice>) {
  try {
    await sendMessage(req.payload, to, message, undefined, req)
  } catch (error) {
    req.payload.logger.error({ err: error, msg: '[usuarios] no se pudo avisar al correo anterior' })
  }
}

/** POST /api/users/:id/email { email, code } — pide el cambio. El código, solo para la propia cuenta. */
const request: Endpoint = {
  path: '/:id/email',
  method: 'post',
  handler: async req => {
    const target = await targetOf(req)
    if (!readSmtp()) throw new APIError(say(req, errors.emailChangeNotSent), 503)
    const body = (await req.json?.().catch(() => null)) as { email?: unknown; code?: unknown } | null
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
    const code = typeof body?.code === 'string' ? body.code.replace(/\s/g, '') : ''
    if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(email) || email.length > 254)
      throw new APIError(say(req, errors.emailInvalid), 400)
    if (email === target.email) throw new APIError(say(req, errors.emailSame), 400)

    limiter ??= new SharedLimiter({
      limit: 5,
      windowMs: 60 * 60_000,
      table: 'rate_limit_windows',
      query: (text, values) => req.payload.db.pool.query(text, values),
    })
    if (!(await limiter.allow(`email:${target.id}`))) throw new APIError(say(req, errors.tooManyAttempts), 429)
    if (!(await receivesMail(email))) throw new APIError(say(req, errors.mailDomain), 400)
    const { totalDocs } = await req.payload.count({
      collection: 'users',
      where: { email: { equals: email } },
      overrideAccess: true,
      req,
    })
    if (totalDocs) throw new APIError(say(req, errors.emailTaken), 409)
    const own = isSelf(req, target.id)
    if (own) {
      // Lo último: el código sirve una vez y no se gasta en una petición que no iba a salir.
      const secret = target.totpEnabled ? unseal(target.totpSecret, req.payload.secret) : null
      const proven = secret ? verifyTotp(secret, code) : await checkCode(req, target.id, 'account', code)
      if (!proven) throw new APIError(say(req, errors.totpInvalid), 400)
    }

    const token = randomBytes(24).toString('hex')
    const store = (data: object) =>
      req.payload.db.updateOne({ collection: 'users', id: target.id, data: data as Record<string, unknown> })
    await store({
      pendingEmail: email,
      pendingEmailUntil: new Date(Date.now() + emailChangeHours * 3_600_000).toISOString(),
      pendingEmailToken: digest(token),
      pendingEmailOwn: own,
    })
    const name = target.name?.trim() || target.email
    try {
      const message = errors.emailChange(name, brandName(), emailChangeHours, own)
      await sendMessage(req.payload, email, message, passwordLink(token), req)
    } catch (error) {
      req.payload.logger.error({ err: error, msg: '[usuarios] no se pudo enviar el enlace al correo nuevo' })
      await store(noPendingEmail)
      throw new APIError(say(req, errors.emailChangeNotSent), 503)
    }
    await warn(req, target.email, errors.emailChangeNotice(name, brandName(), email, false))
    return json({ sent: true })
  },
}

/** POST /api/users/:id/email/cancel — el enlace enviado deja de valer. */
const cancel: Endpoint = {
  path: '/:id/email/cancel',
  method: 'post',
  handler: async req => {
    const { id } = await targetOf(req)
    await req.payload.db.updateOne({ collection: 'users', id, data: noPendingEmail })
    return json({ canceled: true })
  },
}

export const emailChangeEndpoints: Endpoint[] = [request, cancel]

/** La cuenta que espera ese enlace, si sigue vigente. */
export async function pendingChange(req: PayloadRequest, token: string) {
  if (!token) return undefined
  const { docs } = await req.payload.find({
    collection: 'users',
    where: {
      pendingEmailToken: { equals: digest(token) },
      pendingEmailUntil: { greater_than: new Date().toISOString() },
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return docs[0]?.pendingEmail ? { ...docs[0], pendingEmail: docs[0].pendingEmail } : undefined
}

/** Completa el cambio: correo y contraseña nuevos a la vez, y ninguna sesión abierta. */
export async function completeChange(
  req: PayloadRequest,
  user: NonNullable<Awaited<ReturnType<typeof pendingChange>>>,
  password: string,
  current: string,
) {
  if (user.pendingEmailOwn) {
    // El mismo camino que el acceso: cinco fallos bloquean la cuenta diez minutos.
    req.context.passwordCheck = true
    try {
      await req.payload.login({ collection: 'users', data: { email: user.email, password: current }, req })
    } catch (error) {
      const { name, status } = error as { name?: string; status?: number }
      if (status === 401 && name !== 'LockedAuth') throw new APIError(say(req, errors.currentPasswordWrong), 400)
      throw error
    }
  }
  // Lo escribe el sistema: quien abre el enlace aún no ha entrado.
  req.user = null
  await req.payload.update({
    collection: 'users',
    id: user.id,
    overrideAccess: true,
    depth: 0,
    req,
    data: {
      email: user.pendingEmail,
      password,
      emailVerifiedAt: new Date().toISOString(),
      // Con aplicación de autenticación manda ella; sin ella, los códigos llegan al correo nuevo.
      emailCodeEnabled: true,
      ...noPendingEmail,
    },
  })
  await writeAccount(req.payload, user.id, { resetPasswordToken: null, resetPasswordExpiration: null })
  const name = user.name?.trim() || user.email
  await warn(req, user.email, errors.emailChangeNotice(name, brandName(), user.pendingEmail, true))
}
