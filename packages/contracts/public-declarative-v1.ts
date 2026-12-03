/** Public wire contract for declarative records (TER-42). No Payload or server imports.
 *
 * A record appears only when its exact revision was approved and published and
 * the type version of that revision is exposed by a governed decision. Each
 * field is one attribute explicitly marked public; private attributes and
 * optional attributes without a value are absent.
 */
import { exact } from './public-content-v1.ts'

export const declarativeFieldTypes = ['text', 'textarea', 'integer', 'boolean', 'date', 'select'] as const
export type DeclarativeFieldType = typeof declarativeFieldTypes[number]
/** Same expressions as the CMS definition contract. */
export const declarativeTypePattern = '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'
export const declarativeFieldKeyPattern = '^[a-z][a-zA-Z0-9]{0,47}$'
/** Positive 32-bit integers: 1 to 2147483647. */
export const declarativeRecordIdPattern = '^(?:[1-9][0-9]{0,8}|1[0-9]{9}|20[0-9]{8}|21[0-3][0-9]{7}|214[0-6][0-9]{6}|2147[0-3][0-9]{5}|21474[0-7][0-9]{4}|214748[0-2][0-9]{3}|2147483[0-5][0-9]{2}|21474836[0-3][0-9]|214748364[0-7])$'
export const declarativeRecordsLimit = 25
export const declarativeFieldsLimit = 30
/** Integer values stay within plus or minus this bound, as in the CMS definition contract. */
export const declarativeIntegerBound = 2147483647
/** Shape of a date value. It must also be a real calendar date, see `isDeclarativeDate`. */
export const declarativeDatePattern = '^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$'

export const isDeclarativeType = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 48 && new RegExp(declarativeTypePattern).test(value)
export const isDeclarativeRecordId = (value: unknown): value is string =>
  typeof value === 'string' && new RegExp(declarativeRecordIdPattern).test(value)
export function isDeclarativeDate(value: unknown): value is string {
  if (typeof value !== 'string' || !new RegExp(declarativeDatePattern).test(value)) return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export type DeclarativeField =
  | { key: string; label: string; type: 'text' | 'textarea' | 'date' | 'select'; value: string }
  | { key: string; label: string; type: 'integer'; value: number }
  | { key: string; label: string; type: 'boolean'; value: boolean }
export type DeclarativeRecordItem = { id: string; typeVersion: number; fields: DeclarativeField[] }
export type PublicRecordV1 = { schemaVersion: 1; siteId: string; type: string; id: string; typeVersion: number; fields: DeclarativeField[] }
export type PublicRecordsV1 = { schemaVersion: 1; siteId: string; type: string; page: number; nextPage: number | null; truncated: boolean; items: DeclarativeRecordItem[] }

function field(value: unknown): value is DeclarativeField {
  if (!exact(value, ['key', 'label', 'type', 'value']) || typeof value.key !== 'string' || !new RegExp(declarativeFieldKeyPattern).test(value.key) ||
    typeof value.label !== 'string' || value.label.length < 1 || value.label.length > 80) return false
  switch (value.type) {
    case 'integer': return typeof value.value === 'number' && Number.isInteger(value.value) && Math.abs(value.value) <= declarativeIntegerBound
    case 'boolean': return typeof value.value === 'boolean'
    case 'date': return isDeclarativeDate(value.value)
    case 'text': case 'textarea': case 'select': return typeof value.value === 'string'
    default: return false
  }
}

function item(value: unknown, required: readonly string[] = ['id', 'typeVersion', 'fields']): value is Record<string, unknown> & DeclarativeRecordItem {
  if (!exact(value, required) || !isDeclarativeRecordId(value.id) || typeof value.typeVersion !== 'number' ||
    !Number.isInteger(value.typeVersion) || value.typeVersion < 1 || value.typeVersion > 1000 ||
    !Array.isArray(value.fields) || value.fields.length > declarativeFieldsLimit || !value.fields.every(field)) return false
  const keys = value.fields.map(entry => entry.key)
  return new Set(keys).size === keys.length
}

export const isPublicRecordV1 = (value: unknown): value is PublicRecordV1 =>
  item(value, ['schemaVersion', 'siteId', 'type', 'id', 'typeVersion', 'fields']) && value.schemaVersion === 1 &&
  typeof value.siteId === 'string' && isDeclarativeType(value.type)

export function isPublicRecordsV1(value: unknown): value is PublicRecordsV1 {
  if (!exact(value, ['schemaVersion', 'siteId', 'type', 'page', 'nextPage', 'truncated', 'items']) || value.schemaVersion !== 1 ||
    typeof value.siteId !== 'string' || !isDeclarativeType(value.type) ||
    typeof value.page !== 'number' || !Number.isSafeInteger(value.page) || value.page < 1 || value.page > 100 ||
    typeof value.truncated !== 'boolean' || (value.truncated && (value.page !== 100 || value.nextPage !== null)) ||
    (value.nextPage !== null && (value.nextPage !== value.page + 1 || value.nextPage > 100)) ||
    !Array.isArray(value.items) || value.items.length > declarativeRecordsLimit) return false
  if (!value.items.every(entry => item(entry))) return false
  return new Set(value.items.map(entry => (entry as DeclarativeRecordItem).id)).size === value.items.length
}
