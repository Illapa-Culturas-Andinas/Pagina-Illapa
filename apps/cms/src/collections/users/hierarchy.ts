import type {
  Access,
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  Payload,
  PayloadRequest,
  Where,
} from 'payload'
import { APIError } from 'payload'
import { randomBytes } from 'node:crypto'
import { readSmtp } from '@platform/kernel/smtp'
import { type Account, isAdmin, isPrincipal, ledArea, managesPeople } from '../../shared/access.ts'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'
import { invite } from './invitation.ts'

/**
 * Quién manda sobre qué cuentas. Hay un solo administrador principal: gestiona todas y nadie más
 * lo toca. Los demás administradores crean cuentas de cualquier rol, pero solo modifican y eliminan
 * las de jefes de área y editores (y su propia ficha). El jefe de área ve a las personas de la suya, y
 * da de alta, modifica y elimina a sus editores (area.ts). Ser el principal no se concede desde el panel: lo es la
 * primera cuenta de la plataforma o la que diga `PRINCIPAL_ADMIN_EMAIL`.
 */
const account = (req: PayloadRequest) => req.user as Account | null

/** Las cuentas que dependen de `user`, sin contar la suya: lo mismo que `outranks`, como filtro. */
function subordinates(user: Account | null): true | false | Where {
  if (isPrincipal(user)) return true
  if (isAdmin(user)) return { role: { in: ['lead', 'editor'] } }
  const area = ledArea(user)
  return area !== null && { and: [{ role: { equals: 'editor' } }, { area: { equals: area } }] }
}

const orSelf = (user: Account, others: true | false | Where) => {
  const self = { id: { equals: user.id } }
  return typeof others === 'boolean' ? others || self : { or: [others, self] }
}

export const createAccount: Access = ({ req }) => managesPeople(account(req))

/** El jefe ve a todas las personas de su área, también a otros jefes. */
export const readAccount: Access = ({ req }) => {
  const user = account(req)
  if (!user) return false
  const area = ledArea(user)
  return orSelf(user, isAdmin(user) || (area !== null && { area: { equals: area } }))
}

export const updateAccount: Access = ({ req }) => {
  const user = account(req)
  return user ? orSelf(user, subordinates(user)) : false
}

export const deleteAccount: Access = ({ req }) => subordinates(account(req))

/** Ni con permisos de sistema se elimina al principal: la plataforma se quedaría sin dueño. */
export const protectAccounts: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (String(account(req)?.id) === String(id)) throw new APIError(say(req, errors.ownAccount), 403)
  const target = await req.payload.findByID({
    collection: 'users',
    id,
    req,
    overrideAccess: true,
    depth: 0,
    disableErrors: true,
  })
  if (target?.principal) throw new APIError(say(req, errors.principalProtected), 403)
}

export const principalEmail = () => (process.env.PRINCIPAL_ADMIN_EMAIL ?? '').trim().toLowerCase()

/** La primera cuenta de la plataforma es su administrador principal. */
export const assignPrincipal: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation !== 'create' || data.principal) return data // solo el sistema escribe el campo (`ensurePrincipal`)
  const { totalDocs } = await req.payload.count({ collection: 'users', req, overrideAccess: true })
  return totalDocs ? data : { ...data, role: 'admin', principal: true }
}

/**
 * Al arrancar, la cuenta de `PRINCIPAL_ADMIN_EMAIL` es la principal. Si no existe se crea con una
 * contraseña al azar que nadie conoce, y su dueño elige la suya con el enlace que le llega al buzón;
 * por eso no se hace nada sin servidor de correo. La anterior queda como administrador normal.
 * Cada valor se aplica una vez: si después el principal cambia su correo en el panel, lo conserva.
 */
export async function ensurePrincipal(payload: Payload) {
  const email = principalEmail()
  if (!email) return
  if (!readSmtp()) {
    payload.logger.warn('[usuarios] PRINCIPAL_ADMIN_EMAIL necesita SMTP_HOST: no se cambia el administrador principal')
    return
  }
  const users = { collection: 'users', overrideAccess: true, depth: 0 } as const
  const found = (await payload.find({ ...users, where: { email: { equals: email } }, limit: 1 })).docs[0]
  const current = (await payload.find({ ...users, where: { principal: { equals: true } }, limit: 1 })).docs[0]
  if (current?.principalSource === email) return
  if (current && current.id === found?.id) {
    await payload.db.updateOne({ collection: 'users', id: current.id, data: { principalSource: email } })
    return
  }

  const transactionID = (await payload.db.beginTransaction()) ?? undefined
  const req = { transactionID }
  try {
    await payload.update({
      ...users,
      req,
      where: { principal: { equals: true } },
      data: { principal: false, principalSource: null },
    })
    if (found)
      await payload.update({
        ...users,
        req,
        id: found.id,
        data: { role: 'admin', principal: true, principalSource: email },
      })
    else
      await payload.create({
        ...users,
        req,
        data: {
          name: 'Administrador principal',
          email,
          password: randomBytes(32).toString('base64url'),
          role: 'admin',
          principal: true,
          principalSource: email,
          emailCodeEnabled: true,
        },
      })
    if (transactionID) await payload.db.commitTransaction(transactionID)
  } catch (error) {
    if (transactionID) await payload.db.rollbackTransaction(transactionID)
    // El panel arranca igual, con el principal que hubiera (otra réplica pudo adelantarse).
    payload.logger.error({ err: error, msg: '[usuarios] no se pudo aplicar PRINCIPAL_ADMIN_EMAIL' })
    return
  }
  payload.logger.info('[usuarios] administrador principal actualizado desde PRINCIPAL_ADMIN_EMAIL')
  if (found) return
  try {
    const { docs } = await payload.find({ ...users, where: { email: { equals: email } }, limit: 1 })
    if (docs[0]) await invite(payload, docs[0])
  } catch (error) {
    // La cuenta ya existe: su dueño puede pedir el enlace con «¿Olvidó su contraseña?».
    payload.logger.error({ err: error, msg: '[usuarios] no se pudo enviar el enlace al administrador principal' })
  }
}
