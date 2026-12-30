import { createHash, createHmac } from 'node:crypto'
import { safeEqual } from './secret.js'

/**
 * Tokens de servicio de vida corta, en formato JWT (HS256). Un servicio los firma con un secreto
 * que comparte con el que los comprueba; cada token nombra a quién va dirigido (`aud`), en nombre
 * de quién se emite (`sub`) y cuándo caduca (`exp`). Nunca son sesiones: se emiten por petición.
 */
export interface TokenClaims {
  /** Servicio al que va dirigido; un token de otro destinatario no sirve. */
  aud: string
  /** En nombre de quién se emite. */
  sub: string
  /** Caducidad, en segundos desde 1970. */
  exp: number
  [claim: string]: unknown
}

const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
const minSecretLength = 32
/** Margen para relojes desajustados entre servicios. */
const skewSeconds = 30

/** La clave depende del destinatario: un token no vale para otro aunque comparta secreto. */
const signature = (content: string, secret: string, audience: string) =>
  createHmac('sha256', createHmac('sha256', secret).update(`token:${audience}`).digest())
    .update(content)
    .digest('base64url')

/** Firma un token que caduca a los `ttlSeconds`. Con un secreto corto no firma: lanza. */
export function signToken(
  claims: Omit<TokenClaims, 'exp'> & { aud: string; sub: string },
  secret: string,
  ttlSeconds: number,
  now = Date.now(),
): string {
  if (secret.length < minSecretLength) throw new Error('Token secret too short')
  const payload = { ...claims, exp: Math.floor(now / 1000) + ttlSeconds }
  const content = `${header}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`
  return `${content}.${signature(content, secret, claims.aud)}`
}

/**
 * Los datos de un token válido para `audience`, o `null` si la firma, el destinatario o la
 * caducidad no cuadran. Sin secreto (o con uno corto) nada es válido: el servicio queda cerrado.
 */
export function verifyToken(
  token: string,
  secret: string | null | undefined,
  audience: string,
  now = Date.now(),
): TokenClaims | null {
  if (!secret || secret.length < minSecretLength) return null
  const parts = token.split('.')
  // Solo se admite la cabecera propia: ningún otro algoritmo, tampoco «none».
  if (parts.length !== 3 || parts[0] !== header) return null
  if (!safeEqual(signature(`${parts[0]}.${parts[1]}`, secret, audience), parts[2])) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as TokenClaims
    if (claims.aud !== audience || typeof claims.sub !== 'string' || !claims.sub) return null
    if (typeof claims.exp !== 'number' || claims.exp + skewSeconds < now / 1000) return null
    return claims
  } catch {
    return null
  }
}

/** Destinatario de los tokens que el CMS emite para que el panel hable con la API. */
export const apiAudience = 'platform-api'
/** Vida de esos tokens: se piden justo antes de cada llamada. */
export const apiTokenSeconds = 300

/** Destinatario de los avisos (webhooks) que el CMS envía a la API. */
export const webhookAudience = 'platform-webhooks'

const digestOf = (body: string | Uint8Array) => createHash('sha256').update(body).digest('base64url')

/** Firma de un aviso: un token de un minuto ligado al cuerpo exacto que se envía. */
export function signBody(
  body: string | Uint8Array,
  secret: string,
  audience: string,
  sender: string,
  now = Date.now(),
): string {
  return signToken({ aud: audience, sub: sender, digest: digestOf(body) }, secret, 60, now)
}

/** `true` si la firma es válida para `audience` y corresponde a ese cuerpo, byte a byte. */
export function verifyBody(
  token: string,
  body: string | Uint8Array,
  secret: string | null | undefined,
  audience: string,
  now = Date.now(),
): boolean {
  const claims = verifyToken(token, secret, audience, now)
  return typeof claims?.digest === 'string' && safeEqual(claims.digest, digestOf(body))
}
