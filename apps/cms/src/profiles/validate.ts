import { isPublicSourceURL } from '../../../../packages/contracts/public-content-v1.ts'
import { validateLexical, type Reference } from '../editorial/lexical.ts'
import type { ProfileDefinition, ProfileField, ScalarField } from './model.ts'

/** Runtime validator of `profileData` against one profile definition. Pure: the
 * same function serves draft saves (incomplete values admitted), submission,
 * approval and publication (complete), the migration and the unit tests.
 *
 * The result is the normalized value that is stored: optional values that are
 * absent are omitted, list rows lose the transient panel `id`, and nothing is
 * coerced. Unknown keys, wrong types, out-of-range values and unsafe text are
 * rejected; references (pages and Lexical links) are returned for the shared
 * site and publication checks (editorial/content.ts authorizeReferences). */

export type ProfileScalar = string | number | boolean
export type ProfileRow = { [key: string]: ProfileScalar | LexicalValue }
export type LexicalValue = { root: unknown }
export type ProfileValue = ProfileScalar | LexicalValue | ProfileRow | ProfileRow[]
export type ProfileData = { [key: string]: ProfileValue }
export type ProfileParse = { data: ProfileData | null; refs: Reference[] }

export class ProfileDataError extends Error {
  readonly path: string
  constructor(path: string, reason: string) {
    super(`${path} ${reason}`)
    this.path = path
  }
}

export const profileDataBytes = 262144
const singleLineForbidden = /[\u0000-\u001f\u007f-\u009f\p{Cs}]/u
const editorialForbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\p{Cs}]/u
const calendar = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/
const instant = /^([0-9]{4})-([0-9]{2})-([0-9]{2})T([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9](\.[0-9]{1,3})?)?(Z|[+-](0[0-9]|1[0-4]):[0-5][0-9])$/

type Record_ = Record<string, unknown>
function plain(value: unknown): value is Record_ {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function validDate(value: string, timestamp: boolean): boolean {
  const match = calendar.exec(value) ?? (timestamp ? instant.exec(value) : null)
  if (!match || match[1] === '0000') return false
  const day = `${match[1]}-${match[2]}-${match[3]}`
  const parsed = new Date(`${day}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day && Number.isFinite(Date.parse(value))
}

const absent = (value: unknown) => value === undefined || value === null || value === ''

function positiveId(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value
  if (typeof value === 'string' && /^[1-9][0-9]{0,15}$/.test(value) && Number.isSafeInteger(Number(value))) return Number(value)
  return null
}

function scalar(field: ScalarField, value: unknown, path: string, complete: boolean, refs: Reference[]): ProfileScalar | LexicalValue {
  switch (field.kind) {
    case 'text':
    case 'textarea': {
      const forbidden = field.kind === 'text' && field.singleLine ? singleLineForbidden : editorialForbidden
      if (typeof value !== 'string' || value.length > field.maxLength || forbidden.test(value)) {
        throw new ProfileDataError(path, `requiere texto de hasta ${field.maxLength} caracteres sin caracteres de control`)
      }
      if (complete && field.required && !value.trim()) throw new ProfileDataError(path, 'es obligatorio')
      return value
    }
    case 'integer':
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < field.min || value > field.max) {
        throw new ProfileDataError(path, `requiere un entero de ${field.min} a ${field.max}`)
      }
      return value
    case 'boolean':
      if (typeof value !== 'boolean') throw new ProfileDataError(path, 'requiere sí o no')
      return value
    case 'date':
      if (typeof value !== 'string' || value.length > 40 || !validDate(value, field.timestamp)) {
        throw new ProfileDataError(path, field.timestamp ? 'requiere una fecha válida' : 'requiere una fecha AAAA-MM-DD')
      }
      return value
    case 'select':
      if (typeof value !== 'string' || !field.options.some(option => option.value === value)) throw new ProfileDataError(path, 'requiere una opción configurada')
      return value
    case 'url':
      if (!isPublicSourceURL(value) || value.length > 2000) throw new ProfileDataError(path, 'requiere una URL HTTP(S) sin credenciales ni espacios')
      return value
    case 'rich':
      try { refs.push(...validateLexical(value, path, complete && field.required)) } catch { throw new ProfileDataError(path, 'contenido enriquecido no permitido') }
      return value as LexicalValue
    case 'page': {
      const id = positiveId(value)
      if (id === null) throw new ProfileDataError(path, 'requiere una página de este sitio')
      refs.push({ collection: 'pages', id: String(id), path })
      return id
    }
  }
}

function row(fields: readonly ScalarField[], value: unknown, path: string, complete: boolean, refs: Reference[], allOrNothing = false): ProfileRow | null {
  if (!plain(value)) throw new ProfileDataError(path, 'requiere un objeto')
  const keys = fields.map(field => field.key)
  // `id` is the panel's transient row identity: discarded, never stored.
  if (Object.keys(value).some(key => key !== 'id' && !keys.includes(key))) throw new ProfileDataError(path, 'contiene un campo desconocido')
  const present = fields.some(field => !absent(value[field.key]))
  const result: ProfileRow = {}
  for (const field of fields) {
    const item = value[field.key], at = `${path}.${field.key}`
    if (absent(item)) {
      if (complete && (field.required || allOrNothing && present)) throw new ProfileDataError(at, 'es obligatorio')
      continue
    }
    result[field.key] = scalar(field, item, at, complete, refs)
  }
  return Object.keys(result).length ? result : null
}

function value(field: ProfileField, input: unknown, path: string, complete: boolean, refs: Reference[]): ProfileValue | null {
  if (field.kind === 'list') {
    if (!Array.isArray(input) || input.length > field.maxRows) throw new ProfileDataError(path, `admite como máximo ${field.maxRows} elementos`)
    const rows = input.map((item, index) => row(field.fields, item, `${path}.${index}`, complete, refs) ?? {})
    if (complete && field.required && !rows.length) throw new ProfileDataError(path, 'es obligatorio: añada al menos un elemento')
    return rows.length ? rows : null
  }
  if (field.kind === 'group') return row(field.fields, input, path, complete, refs, field.allOrNothing)
  return scalar(field, input, path, complete, refs)
}

/** Validates and normalizes `profileData` for `definition`. `complete` is false
 * for draft saves and true for submission, approval and publication. */
export function parseProfileData(definition: ProfileDefinition, input: unknown, complete: boolean, prefix = 'profileData'): ProfileParse {
  const refs: Reference[] = []
  if (absent(input) || plain(input) && !Object.keys(input).length) {
    if (complete) for (const field of definition.fields) if (field.required) throw new ProfileDataError(`${prefix}.${field.key}`, 'es obligatorio')
    return { data: null, refs }
  }
  if (!definition.fields.length) throw new ProfileDataError(prefix, `no admite datos para el perfil ${definition.label}`)
  if (!plain(input)) throw new ProfileDataError(prefix, 'requiere un objeto')
  const keys = definition.fields.map(field => field.key)
  if (Object.keys(input).some(key => !keys.includes(key))) throw new ProfileDataError(prefix, 'contiene un campo desconocido')
  const data: ProfileData = {}
  for (const field of definition.fields) {
    const item = input[field.key], path = `${prefix}.${field.key}`
    if (absent(item) || Array.isArray(item) && !item.length && field.kind === 'list') {
      if (complete && field.required) throw new ProfileDataError(path, 'es obligatorio')
      continue
    }
    const result = value(field, item, path, complete, refs)
    if (result !== null) data[field.key] = result
    else if (complete && field.required) throw new ProfileDataError(path, 'es obligatorio')
  }
  if (new TextEncoder().encode(JSON.stringify(data)).length > profileDataBytes) throw new ProfileDataError(prefix, 'supera 256 KiB')
  return { data: Object.keys(data).length ? data : null, refs }
}
