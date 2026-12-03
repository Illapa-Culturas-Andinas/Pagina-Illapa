/** TER-42 declarative content: the closed, data-only contract.
 *
 * Pure module (no imports). Definitions are data: there is no expression,
 * pattern, SQL, script or hook that an operator can supply. Adding a field type
 * is a reviewed code change plus a migration of the database enum.
 */
export const attributeTypes = ['text', 'textarea', 'integer', 'boolean', 'date', 'select'] as const
export type AttributeType = typeof attributeTypes[number]

export const limits = Object.freeze({
  attributes: 30,
  label: 80,
  textDefault: 200,
  textMaximum: 500,
  textareaDefault: 2000,
  textareaMaximum: 10000,
  options: 50,
  option: 80,
  integerBound: 2147483647,
  valuesBytes: 65536,
  versions: 1000,
})

export const definitionKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
export const attributeKeyPattern = /^[a-z][a-zA-Z0-9]{0,47}$/
// Names with a meaning to the runtime or to the entry envelope.
const reservedKeys = new Set(['id', 'site', 'definition', 'revision', 'values', 'createdAt', 'updatedAt', 'prototype'])

export type Attribute = {
  key: string
  label: string
  type: AttributeType
  required: boolean
  maxLength: number | null
  min: number | null
  max: number | null
  /** One option per line; only for select. */
  options: string | null
  /** Projected by the public read only when this exact version is also exposed
   * by a governed decision and the record revision is published. */
  isPublic: boolean
}

export class DeclarativeError extends Error {}
function fail(message: string): never { throw new DeclarativeError(message) }

export function plainObject(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${path}: object required`)
  const prototype = Object.getPrototypeOf(value)
  if (prototype !== Object.prototype && prototype !== null) fail(`${path}: plain object required`)
  return value as Record<string, unknown>
}

export function onlyKeys(value: Record<string, unknown>, allowed: readonly string[], path: string) {
  // The rejected name is deliberately not echoed back.
  if (Object.keys(value).some(key => !allowed.includes(key))) fail(`${path}: unknown property`)
}

const absent = (value: unknown) => value === undefined || value === null || value === ''
// C0/C1 controls (and DEL) plus unpaired surrogates, which jsonb cannot store.
const singleLineForbidden = /[\u0000-\u001f\u007f-\u009f\p{Cs}]/u
const multiLineForbidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\p{Cs}]/u

function line(value: unknown, maximum: number, path: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maximum || singleLineForbidden.test(value)) {
    fail(`${path}: single-line text of 1 to ${maximum} characters required`)
  }
  return value
}

function integer(value: unknown, minimum: number, maximum: number, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    fail(`${path}: integer from ${minimum} to ${maximum} required`)
  }
  return value
}

export function selectOptions(options: string): string[] {
  return options.split('\n')
}

export function parseDefinitionKey(value: unknown): string {
  if (typeof value !== 'string' || value.length > 48 || !definitionKeyPattern.test(value)) {
    fail('key: lowercase hyphenated identifier of at most 48 characters required')
  }
  return value
}

export function parseAttributes(input: unknown): Attribute[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > limits.attributes) {
    fail(`attributes: 1 to ${limits.attributes} fields required`)
  }
  const seen = new Set<string>()
  return input.map((raw, index): Attribute => {
    const path = `attributes[${index}]`
    const row = plainObject(raw, path)
    // `id` is the panel's transient row identity; it is discarded, never stored.
    onlyKeys(row, ['id', 'key', 'label', 'type', 'required', 'maxLength', 'min', 'max', 'options', 'isPublic'], path)
    const key = row.key
    if (typeof key !== 'string' || !attributeKeyPattern.test(key) || reservedKeys.has(key) || key in Object.prototype) {
      fail(`${path}.key: unreserved camelCase identifier of at most 48 characters required`)
    }
    if (seen.has(key)) fail(`${path}.key: duplicate field key`)
    seen.add(key)
    const type = attributeTypes.find(candidate => candidate === row.type)
    if (!type) fail(`${path}.type: unsupported field type`)
    if (!absent(row.required) && typeof row.required !== 'boolean') fail(`${path}.required: boolean required`)
    if (!absent(row.isPublic) && typeof row.isPublic !== 'boolean') fail(`${path}.isPublic: boolean required`)
    const textual = type === 'text' || type === 'textarea'
    if (!textual && !absent(row.maxLength)) fail(`${path}.maxLength: only valid for text fields`)
    if (type !== 'integer' && (!absent(row.min) || !absent(row.max))) fail(`${path}: min and max are only valid for integer fields`)
    if (type !== 'select' && !absent(row.options)) fail(`${path}.options: only valid for select fields`)
    const attribute: Attribute = {
      key, label: line(row.label, limits.label, `${path}.label`), type, required: row.required === true,
      maxLength: null, min: null, max: null, options: null, isPublic: row.isPublic === true,
    }
    if (textual) {
      const [fallback, ceiling] = type === 'text' ? [limits.textDefault, limits.textMaximum] : [limits.textareaDefault, limits.textareaMaximum]
      attribute.maxLength = absent(row.maxLength) ? fallback : integer(row.maxLength, 1, ceiling, `${path}.maxLength`)
    }
    if (type === 'integer') {
      const bound = limits.integerBound
      if (!absent(row.min)) attribute.min = integer(row.min, -bound, bound, `${path}.min`)
      if (!absent(row.max)) attribute.max = integer(row.max, -bound, bound, `${path}.max`)
      if (attribute.min !== null && attribute.max !== null && attribute.min > attribute.max) fail(`${path}: min exceeds max`)
    }
    if (type === 'select') {
      if (typeof row.options !== 'string' || row.options.length > limits.options * (limits.option + 2)) fail(`${path}.options: one option per line required`)
      const options = selectOptions(row.options.replace(/\r\n/g, '\n'))
      if (options.length > limits.options) fail(`${path}.options: at most ${limits.options} options`)
      for (const option of options) {
        if (line(option, limits.option, `${path}.options`) !== option.trim()) fail(`${path}.options: options cannot have surrounding spaces`)
      }
      if (new Set(options).size !== options.length) fail(`${path}.options: duplicate option`)
      attribute.options = options.join('\n')
    }
    return attribute
  })
}

function calendarDate(value: string): boolean {
  const match = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/.exec(value)
  if (!match || match[1] === '0000') return false
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/** Validates a complete replacement of an entry's values against one definition
 * version. No coercion, no defaults, no nulls: optional fields are omitted.
 */
export function parseValues(attributes: readonly Attribute[], input: unknown): Record<string, string | number | boolean> {
  const values = plainObject(input, 'values')
  onlyKeys(values, attributes.map(attribute => attribute.key), 'values')
  const result: Record<string, string | number | boolean> = {}
  for (const attribute of attributes) {
    const path = `values.${attribute.key}`
    if (!Object.hasOwn(values, attribute.key)) {
      if (attribute.required) fail(`${path}: required`)
      continue
    }
    const value = values[attribute.key]
    switch (attribute.type) {
      case 'text':
      case 'textarea': {
        const maximum = attribute.maxLength ?? 0
        const forbidden = attribute.type === 'text' ? singleLineForbidden : multiLineForbidden
        if (typeof value !== 'string' || value.length > maximum || forbidden.test(value) || attribute.required && !value.trim()) {
          fail(`${path}: text of at most ${maximum} characters required`)
        }
        result[attribute.key] = value
        break
      }
      case 'integer':
        result[attribute.key] = integer(value, attribute.min ?? -limits.integerBound, attribute.max ?? limits.integerBound, path)
        break
      case 'boolean':
        if (typeof value !== 'boolean') fail(`${path}: boolean required`)
        result[attribute.key] = value
        break
      case 'date':
        if (typeof value !== 'string' || !calendarDate(value)) fail(`${path}: calendar date YYYY-MM-DD required`)
        result[attribute.key] = value
        break
      case 'select':
        if (typeof value !== 'string' || !selectOptions(attribute.options ?? '').includes(value)) fail(`${path}: configured option required`)
        result[attribute.key] = value
        break
      default:
        fail(`${path}: unsupported field type`)
    }
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > limits.valuesBytes) fail('values: exceeds 64 KiB')
  return result
}
