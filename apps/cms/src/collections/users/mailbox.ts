import { Resolver } from 'node:dns/promises'
import { readSmtp } from '@platform/kernel/smtp'
import { type CollectionBeforeChangeHook, type CollectionBeforeValidateHook, ValidationError } from 'payload'
import { errors } from '../../shared/errors.ts'
import { say } from '../../shared/i18n.ts'

/**
 * Que el correo de una cuenta exista y sea de quien la usa. Al escribirlo se comprueba que su dominio
 * recibe correo. Si existe ese buzón en concreto no se puede saber desde fuera (los servidores no lo
 * dicen): lo demuestra su dueño, con el código que recibe en su primer acceso.
 */
type Lookup = Pick<Resolver, 'resolveMx' | 'resolve4' | 'resolve6'>

const missing = (error: unknown) => ['ENOTFOUND', 'ENODATA'].includes((error as { code?: string })?.code ?? '')

/** `false` solo si el DNS afirma que el dominio no recibe correo. Si no responde, se da por bueno. */
export async function receivesMail(email: string, dns: Lookup = new Resolver({ timeout: 2000, tries: 2 })) {
  const domain = email.slice(email.lastIndexOf('@') + 1)
  try {
    const servers = await dns.resolveMx(domain)
    // Un único MX vacío («.») declara que el dominio no acepta correo (RFC 7505).
    if (servers.length) return servers.some(({ exchange }) => exchange !== '' && exchange !== '.')
  } catch (error) {
    if (!missing(error)) return true
    if ((error as { code?: string }).code === 'ENOTFOUND') return false
  }
  // Sin MX, el correo va a la dirección del propio dominio (RFC 5321).
  const addresses = await Promise.allSettled([dns.resolve4(domain), dns.resolve6(domain)])
  return addresses.some(result => (result.status === 'fulfilled' ? result.value.length > 0 : !missing(result.reason)))
}

export const changesEmail = (data: { email?: unknown } | undefined, original: { email?: unknown } | undefined) =>
  typeof data?.email === 'string' && data.email.trim().toLowerCase() !== original?.email

export const checkMailDomain =
  (dns?: Lookup): CollectionBeforeValidateHook =>
  async ({ data, operation, originalDoc, req }) => {
    // Al elegir contraseña nueva, Payload valida la cuenta entera sin decir cómo era: el correo no cambia.
    if (operation === 'update' && !originalDoc) return data
    // Sin servidor de correo la plataforma no escribe a nadie; la siembra y las tareas saben lo que hacen.
    if (!readSmtp() || req.payloadAPI === 'local' || !changesEmail(data, originalDoc)) return data
    if (!(await receivesMail(data?.email.trim(), dns)))
      throw new ValidationError(
        { collection: 'users', errors: [{ path: 'email', message: say(req, errors.mailDomain) }], req },
        req.t,
      )
    return data
  }

/**
 * Una cuenta que crea un administrador (o a la que le cambia el correo) entra la primera vez con un
 * código enviado a su buzón. Quien cambia su propio correo solo vuelve a quedar «sin validar».
 */
export const requireMailboxProof: CollectionBeforeChangeHook = ({ data, operation, originalDoc, req }) => {
  if (!req.user || !changesEmail(data, originalDoc)) return data
  const byAnother = operation === 'create' || String(req.user.id) !== String(originalDoc?.id)
  return { ...data, emailVerifiedAt: null, ...(byAnother && readSmtp() ? { emailCodeEnabled: true } : {}) }
}
