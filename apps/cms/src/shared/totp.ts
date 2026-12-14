import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Verificación en dos pasos con códigos de un solo uso por tiempo (TOTP, RFC 6238): los que
 * generan Google Authenticator, Microsoft Authenticator, 1Password y similares. Código puro,
 * sin dependencias: HMAC-SHA1, 6 dígitos, periodo de 30 segundos.
 */
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const period = 30
const digits = 6

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return bits ? out + alphabet[(value << (5 - bits)) & 31] : out
}

export function base32Decode(text: string): Buffer {
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const char of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    value = (value << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

/** Clave nueva de 160 bits, en base32: es lo que la persona escribe en su aplicación. */
export const generateSecret = () => base32Encode(randomBytes(20))

/** Código vigente en el instante dado. */
export function totp(secret: string, now = Date.now()): string {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / period)))
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest()
  const offset = hmac[hmac.length - 1] & 15
  const number = hmac.readUInt32BE(offset) & 0x7fffffff
  return String(number % 10 ** digits).padStart(digits, '0')
}

/** Acepta el código vigente y los de un periodo antes y después, por el desfase de reloj del teléfono. */
export function verifyTotp(secret: string, code: unknown, now = Date.now()): boolean {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return false
  const given = Buffer.from(code)
  return [-1, 0, 1].some(step => timingSafeEqual(given, Buffer.from(totp(secret, now + step * period * 1000))))
}

/** Dirección que entienden las aplicaciones de autenticación para añadir la cuenta. */
export function otpauthUri(secret: string, account: string, issuer: string): string {
  const label = encodeURIComponent(`${issuer}:${account}`)
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${digits}&period=${period}`
}

// La clave se guarda cifrada (AES-256-GCM) con una clave derivada del secreto del CMS:
// una copia de la base de datos, sola, no basta para generar códigos.
const keyOf = (appSecret: string) => createHash('sha256').update(`totp:${appSecret}`).digest()

export function seal(secret: string, appSecret: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyOf(appSecret), iv)
  const data = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map(part => part.toString('base64url')).join('.')
}

export function unseal(sealed: unknown, appSecret: string): string | null {
  if (typeof sealed !== 'string') return null
  const [iv, tag, data] = sealed.split('.').map(part => Buffer.from(part, 'base64url'))
  if (!iv || !tag || !data) return null
  try {
    const decipher = createDecipheriv('aes-256-gcm', keyOf(appSecret), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
