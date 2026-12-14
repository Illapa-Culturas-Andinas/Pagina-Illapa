import { APIError, type CollectionBeforeLoginHook, type Endpoint, type Field, type PayloadRequest } from 'payload'
import { isAdmin } from '../../shared/access.ts'
import { brandName } from '../../shared/brand.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { generateSecret, otpauthUri, seal, unseal, verifyTotp } from '../../shared/totp.ts'

/**
 * Verificación en dos pasos de una cuenta. La activa cada persona desde «Mi cuenta» con su
 * aplicación de autenticación; desde entonces, entrar exige la contraseña y un código.
 * Un administrador puede restablecer la de otra cuenta (teléfono perdido).
 */
export const totpCookie = 'cms-totp'

const nobody = () => false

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
  { name: 'twoFactor', type: 'ui', admin: { components: { Field: '/admin/account/TwoFactor#TwoFactor' } } },
]

/** Clave de una cuenta, descifrada; `null` si no tiene. */
async function secretOf(req: PayloadRequest, id: number | string) {
  const user = await req.payload.findByID({ collection: 'users', id, req, overrideAccess: true, depth: 0 })
  return { enabled: Boolean(user.totpEnabled), secret: unseal(user.totpSecret, req.payload.secret), email: user.email }
}

const save = (req: PayloadRequest, id: number | string, data: { totpSecret?: string | null; totpEnabled: boolean }) =>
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

/** Con los dos pasos activos, la contraseña sola no basta para entrar. */
export const requireSecondStep: CollectionBeforeLoginHook = async ({ req, user }) => {
  const { enabled, secret } = await secretOf(req, user.id)
  if (!enabled || !secret) return user
  if (!verifyTotp(secret, loginCode(req))) throw new APIError(say(req, errors.totpRequired), 401)
  return user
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

/** POST /api/users/:id/totp/reset — un administrador la quita a OTRA cuenta que perdió su teléfono. */
const reset: Endpoint = {
  path: '/:id/totp/reset',
  method: 'post',
  handler: async req => {
    const user = signedIn(req)
    const id = String(req.routeParams?.id ?? '')
    if (!isAdmin(user) || String(user.id) === id) throw new APIError(say(req, errors.totpResetDenied), 403)
    await save(req, id, { totpSecret: null, totpEnabled: false })
    return Response.json({ enabled: false })
  },
}

export const twoFactorEndpoints: Endpoint[] = [setup, enable, disable, reset]
