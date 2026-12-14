import { createHmac, timingSafeEqual } from 'node:crypto'

/** Enlace de vista previa: firma `id.caducidad` con el secreto del CMS. La web lo
 * reenvía tal cual y nunca conoce el secreto; caduca solo. */
const domain = 'illapa/preview/v1'
export const previewLifetimeSeconds = 2 * 60 * 60

const sign = (secret: string, id: number, expires: number) =>
  createHmac('sha256', secret).update(`${domain}:${id}:${expires}`).digest('base64url')

export function previewToken(secret: string, id: number, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + previewLifetimeSeconds
  return `${expires}.${sign(secret, id, expires)}`
}

export function validPreviewToken(secret: string, id: number, token: unknown, now = Date.now()): boolean {
  if (typeof token !== 'string' || !secret) return false
  const [rawExpires, signature, ...rest] = token.split('.')
  const expires = Number(rawExpires)
  if (rest.length || !signature || !Number.isSafeInteger(expires) || expires * 1000 < now) return false
  const expected = Buffer.from(sign(secret, id, expires))
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given)
}
