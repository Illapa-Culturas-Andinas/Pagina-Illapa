import {
  APIError,
  type CollectionBeforeLoginHook,
  type CollectionBeforeOperationHook,
  type Endpoint,
  type Field,
  type PayloadRequest,
} from 'payload'
import { readSmtp } from '@platform/kernel/smtp'
import { brandName } from '../../shared/brand.ts'
import { outranks } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { generateSecret, otpauthUri, seal, unseal, verifyTotp } from '../../shared/totp.ts'
import { checkCode, sendCode } from './emailCode.ts'

/**
 * Verificación en dos pasos de una cuenta. La activa cada persona desde «Mi cuenta», con su
 * aplicación de autenticación o con códigos por correo; desde entonces, entrar exige la contraseña
 * y un código. Con las dos activas manda la aplicación. `TWO_FACTOR_REQUIRED=true` la exige a todas
 * las cuentas: la que no tenga la aplicación recibe el código por correo.
 * Quien manda sobre otra cuenta (hierarchy.ts) puede restablecer la suya (teléfono perdido).
 */
export const totpCookie = 'cms-totp'

const nobody = () => false

/** Si la plataforma exige los dos pasos a todas las cuentas. Sin servidor de correo nadie podría entrar: no arranca. */
export function twoFactorRequired(env: Record<string, string | undefined> = process.env): boolean {
  if (env.TWO_FACTOR_REQUIRED !== 'true') return false
  if (!readSmtp(env)) throw new Error('TWO_FACTOR_REQUIRED=true necesita SMTP_HOST: los códigos salen por correo')
  return true
}

export const twoFactorFields: Field[] = [
  // La clave nunca sale por la API ni se edita a mano: solo la escriben estos endpoints.
  {
    name: 'totpSecret',
    type: 'text',
    access: { read: nobody, create: nobody, update: nobody },
    admin: { hidden: true },
  },
  {
    name: 'totpEnabled',
    type: 'checkbox',
    defaultValue: false,
    access: { create: nobody, update: nobody },
    admin: { hidden: true },
  },
  {
    name: 'emailCodeEnabled',
    type: 'checkbox',
    defaultValue: false,
    access: { create: nobody, update: nobody },
    admin: { hidden: true },
  },
  { name: 'twoFactor', type: 'ui', admin: { components: { Field: '/admin/account/TwoFactor#TwoFactor' } } },
]

/** Clave de una cuenta, descifrada; `null` si no tiene. */
async function secretOf(req: PayloadRequest, id: number | string) {
  const user = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0 })
  return {
    enabled: Boolean(user.totpEnabled),
    byEmail: Boolean(user.emailCodeEnabled),
    secret: unseal(user.totpSecret, req.payload.secret),
    email: user.email,
    verified: Boolean(user.emailVerifiedAt),
  }
}

type Saved = { totpSecret?: string | null; totpEnabled?: boolean; emailCodeEnabled?: boolean; emailVerifiedAt?: string }
const save = (req: PayloadRequest, id: number | string, data: Saved) =>
  req.payload.update({ collection: 'users', id, req, overrideAccess: true, depth: 0, data })

const codeFrom = async (req: PayloadRequest) => {
  const body = (await req.json?.().catch(() => null)) as { code?: unknown } | null
  return typeof body?.code === 'string' ? body.code.replace(/\s/g, '') : ''
}

/** El código llega en la cabecera `X-TOTP` (API) o en una cookie de un solo uso que escribe la pantalla de acceso. */
function loginCode(req: PayloadRequest): string {
  const header = req.headers.get('x-totp')
  if (header) return header.trim()
  return new RegExp(`(?:^|;\\s*)${totpCookie}=(\\d{6})(?:;|$)`).exec(req.headers.get('cookie') ?? '')?.[1] ?? ''
}

/** Quien abre el enlace de «¿Olvidó su contraseña?» ya demostró que el buzón es suyo. */
export const noteMailboxProof: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation === 'resetPassword') req.context.mailboxProven = true
  return args
}

/**
 * Con los dos pasos activos, la contraseña sola no basta para entrar. Con códigos por correo, el
 * primer intento (contraseña correcta, sin código) envía uno; el segundo entra con él.
 */
export const requireSecondStep: CollectionBeforeLoginHook = async ({ req, user }) => {
  // Solo se comprueba la contraseña, para confirmar un cambio de correo: la sesión que abre Payload se cierra.
  if (req.context.passwordCheck) return user
  const { enabled, secret, byEmail, email, verified } = await secretOf(req, user.id)
  // Payload guarda después la sesión con este mismo `user`: el dato va también en él para que no se pierda.
  const proven = async () => {
    if (verified) return user
    const emailVerifiedAt = new Date().toISOString()
    await save(req, user.id, { emailVerifiedAt })
    return Object.assign(user, { emailVerifiedAt })
  }
  // Crear la contraseña con el enlace del correo no abre sesión (invitation.ts): no hay segundo paso que pedir.
  if (req.context.passwordOnly) return proven()
  const code = loginCode(req)
  if (enabled && secret) {
    if (!verifyTotp(secret, code)) throw new APIError(say(req, errors.totpRequired), 401)
    return user
  }
  if (req.context.mailboxProven) return proven()
  // El propio servidor (siembra, tareas) no tiene a quién preguntar.
  if (!(byEmail || twoFactorRequired()) || req.payloadAPI === 'local') return user
  if (!code) {
    await sendCode(req, { id: user.id, email }, 'login')
    throw new APIError(say(req, errors.codeSent), 401)
  }
  if (!(await checkCode(req, user.id, 'login', code))) throw new APIError(say(req, errors.codeWrong), 401)
  return proven()
}

const signedIn = (req: PayloadRequest) => {
  if (!req.user) throw new APIError(say(req, errors.signIn), 401)
  return req.user
}

/** POST /api/users/totp/setup — genera una clave nueva (aún sin activar) y la devuelve una sola vez. */
const setup: Endpoint = {
  path: '/totp/setup',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    if ((await secretOf(req, user.id)).enabled) throw new APIError(say(req, errors.totpAlreadyOn), 409)
    const secret = generateSecret()
    await save(req, user.id, { totpSecret: seal(secret, req.payload.secret), totpEnabled: false })
    return Response.json({ secret, uri: otpauthUri(secret, String(user.email), brandName()) })
  },
}

/** POST /api/users/totp/enable { code } — se activa al demostrar que la aplicación ya genera códigos válidos. */
const enable: Endpoint = {
  path: '/totp/enable',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    const { secret } = await secretOf(req, user.id)
    if (!secret || !verifyTotp(secret, await codeFrom(req))) throw new APIError(say(req, errors.totpInvalid), 400)
    await save(req, user.id, { totpEnabled: true })
    return Response.json({ enabled: true })
  },
}

/** POST /api/users/totp/disable { code } — desactivarla exige un código válido. */
const disable: Endpoint = {
  path: '/totp/disable',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    const { secret, enabled } = await secretOf(req, user.id)
    if (enabled && (!secret || !verifyTotp(secret, await codeFrom(req)))) {
      throw new APIError(say(req, errors.totpInvalid), 400)
    }
    await save(req, user.id, { totpSecret: null, totpEnabled: false })
    return Response.json({ enabled: false })
  },
}

/**
 * POST /api/users/:id/totp/reset — se quita a OTRA cuenta que perdió su teléfono. Si su correo sigue sin
 * validar, el código por correo se mantiene: si no, bastaría restablecerla para saltarse la prueba.
 */
const reset: Endpoint = {
  path: '/:id/totp/reset',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    const id = String(req.routeParams?.id ?? '')
    const target = await req.payload.findByID({
      collection: 'users',
      id,
      req,
      overrideAccess: true,
      depth: 0,
      disableErrors: true,
    })
    if (!target || String(user.id) === id || !outranks(user, target))
      throw new APIError(say(req, errors.totpResetDenied), 403)
    const byEmail = Boolean(target.emailCodeEnabled && !target.emailVerifiedAt)
    await save(req, id, { totpSecret: null, totpEnabled: false, emailCodeEnabled: byEmail })
    return Response.json({ enabled: false, byEmail })
  },
}

/** GET /api/users/email-code — si aquí se pueden enviar códigos por correo y si los dos pasos son obligatorios. */
const emailStatus: Endpoint = {
  path: '/email-code',
  method: 'get',
  handler: req => {
    signedIn(req)
    return Response.json({ available: Boolean(readSmtp()), required: twoFactorRequired() })
  },
}

/** POST /api/users/email-code/send — envía un código a la propia cuenta, para activarla o desactivarla. */
const emailSend: Endpoint = {
  path: '/email-code/send',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    if (!readSmtp()) throw new APIError(say(req, errors.codeNotSent), 503)
    await sendCode(req, { id: user.id, email: String(user.email) }, 'account')
    return Response.json({ sent: true })
  },
}

/** POST /api/users/email-code/{enable,disable} { code } — las dos exigen el código recibido. */
const emailSwitch = (path: string, enabled: boolean): Endpoint => ({
  path,
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    if (!(await checkCode(req, user.id, 'account', await codeFrom(req))))
      throw new APIError(say(req, errors.totpInvalid), 400)
    // El código recibido demuestra, de paso, que el buzón es suyo.
    await save(req, user.id, { emailCodeEnabled: enabled, emailVerifiedAt: new Date().toISOString() })
    return Response.json({ enabled })
  },
})

export const twoFactorEndpoints: Endpoint[] = [
  setup,
  enable,
  disable,
  reset,
  emailStatus,
  emailSend,
  emailSwitch('/email-code/enable', true),
  emailSwitch('/email-code/disable', false),
]
