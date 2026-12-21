import { createHmac } from 'node:crypto'
import { safeEqual } from '@platform/kernel/secret'

/** Enlace de vista previa: firma `id.caducidad` con el secreto del CMS. La web lo
 * reenvía tal cual y nunca conoce el secreto; caduca solo. */
const domain = 'cms/preview/v1'
const hour = 60 * 60

const sign = (secret: string, id: number, expires: number) =>
  createHmac('sha256', secret).update(`${domain}:${id}:${expires}`).digest('base64url')

/** La caducidad se redondea a la hora (dura entre una y dos): el panel recalcula el enlace
 * en cada autoguardado y, si cambiara, el marco se recargaría entero en vez de refrescarse. */
export function previewToken(secret: string, id: number, now = Date.now()): string {
  const expires = (Math.floor(now / 1000 / hour) + 2) * hour
  return `${expires}.${sign(secret, id, expires)}`
}

export function validPreviewToken(secret: string, id: number, token: unknown, now = Date.now()): boolean {
  if (typeof token !== 'string' || !secret) return false
  const [rawExpires, signature, ...rest] = token.split('.')
  const expires = Number(rawExpires)
  if (rest.length || !signature || !Number.isSafeInteger(expires) || expires * 1000 < now) return false
  return safeEqual(sign(secret, id, expires), signature)
}
