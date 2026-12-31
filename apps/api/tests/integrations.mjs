import { Ajv2020 } from 'ajv/dist/2020.js'
import { openapi } from '../dist/core/integrations.js'
import { Limits } from '../dist/core/limits.js'
import { KeyGuard } from '../dist/modules/keys/keys.guard.js'
import { hashOf, newKey } from '../dist/modules/keys/keys.secret.js'

/** Lo que comparten las pruebas de la API para otros sistemas: claves en memoria y el contrato como juez. */
export const sites = ['site-en', 'site-es']

const ajv = new Ajv2020({
  strict: false,
  logger: false,
  formats: { uuid: true, uri: true, date: true, 'date-time': true, email: true },
})

/** Los errores de un cuerpo frente a un esquema del contrato; `null` si lo cumple. */
export function against(schema, body) {
  const valid = ajv.compile({ ...openapi, $ref: `#/components/schemas/${schema}` })
  return valid(JSON.parse(JSON.stringify(body))) ? null : valid.errors
}

/** Una puerta con las claves dadas. `keyed.nombre` es la petición de esa clave. */
export function guardWith(given, config = {}) {
  const items = new Map()
  const keyed = {}
  for (const [name, extra] of Object.entries(given)) {
    const { id, key } = newKey(Boolean(extra.test))
    const item = { id, name, scopes: [], sites: null, test: false, rateLimit: 120, expiresAt: null, ...extra }
    items.set(id, { hash: hashOf(key), item })
    keyed[name] = request(key)
  }
  const used = []
  const keys = { active: async id => items.get(id) ?? null, used: async id => void used.push(id) }
  return { guard: new KeyGuard({ sites, ...config }, keys, new Limits()), keyed, used, keys }
}

export const request = (key, extra = {}) => ({
  ip: '192.0.2.1',
  headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...extra },
})

/** Una respuesta que solo anota sus cabeceras. */
export const reply = () => ({
  sent: {},
  header(name, value) {
    this.sent[name] = value
    return this
  },
})

export const fails = (code, status) => error => error.code === code && error.getStatus() === status
