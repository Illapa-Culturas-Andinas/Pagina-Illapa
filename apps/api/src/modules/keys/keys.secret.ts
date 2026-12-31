import { createHash, randomBytes } from 'node:crypto'

/**
 * Una clave es `api_live_<id>_<secreto>` (o `api_test_…`): el prefijo la hace reconocible si se filtra, el
 * identificador permite encontrarla y nombrarla, y el secreto tiene 256 bits al azar. Por eso basta una huella
 * SHA-256: no hay nada que adivinar probando.
 */
const shape = /^api_(live|test)_([0-9a-f]{12})_([A-Za-z0-9_-]{43})$/

export const hashOf = (key: string): string => createHash('sha256').update(key).digest('hex')

export function newKey(test: boolean): { id: string; key: string } {
  const id = randomBytes(6).toString('hex')
  return { id, key: `api_${test ? 'test' : 'live'}_${id}_${randomBytes(32).toString('base64url')}` }
}

/** El identificador de una clave bien formada, o `null`. */
export const idOf = (key: string): string | null => shape.exec(key)?.[2] ?? null
