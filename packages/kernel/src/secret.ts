import { timingSafeEqual } from 'node:crypto'

/**
 * Compara dos secretos en tiempo constante: lo que tarda no revela en qué carácter difieren.
 * Es el único lugar de la plataforma donde se comparan secretos.
 */
export function safeEqual(expected: string, given: string): boolean {
  const a = Buffer.from(expected)
  const b = Buffer.from(given)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** El token de una cabecera `Authorization: Bearer …`; vacío si no lo trae. */
export function bearerToken(authorization: string | null | undefined): string {
  return /^Bearer (.+)$/.exec(authorization ?? '')?.[1] ?? ''
}

/**
 * `true` si la cabecera trae exactamente el secreto esperado. Sin secreto configurado, o con uno
 * más corto que `minLength`, nada coincide: un servicio sin configurar queda cerrado.
 */
export function bearerMatches(
  authorization: string | null | undefined,
  secret: string | null | undefined,
  minLength = 1,
): boolean {
  return Boolean(secret) && secret!.length >= minLength && safeEqual(secret!, bearerToken(authorization))
}
