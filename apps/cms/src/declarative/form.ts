/** TER-42 panel helpers: pure, browser-safe and advisory only.
 *
 * Every validity decision delegates to the same parsers the server runs, so the
 * panel cannot drift into a second rule set. The server guard and PostgreSQL
 * remain the authority; nothing here grants, coerces or persists anything.
 */
import {
  DeclarativeError, limits, parseAttributes, parseDefinitionKey, parseValues, selectOptions,
  type Attribute, type AttributeType,
} from './schema.ts'

export type SiteStatus = 'draft' | 'active' | 'archived'
export type CatalogSite = { id: number; siteId: string; name: string; status: SiteStatus; roles: string[]; capabilities: string[] }
/** Latest version of one type on one site. */
export type CatalogType = { id: number; site: number; key: string; version: number; label: string }
export type Catalog = { sites: CatalogSite[]; types: CatalogType[]; truncated: boolean }
export type Values = Record<string, unknown>

export const typeLabels: Record<AttributeType, string> = {
  text: 'Texto de una línea', textarea: 'Texto largo', integer: 'Número entero',
  boolean: 'Sí o no', date: 'Fecha', select: 'Selección única',
}
const statusLabels: Record<SiteStatus, string> = { draft: 'borrador', active: 'activo', archived: 'archivado, solo lectura' }

/** Relationship values arrive as an id, a numeric string or a populated document. */
export function recordId(value: unknown): number | undefined {
  const raw = value && typeof value === 'object' ? Reflect.get(value, 'id') : value
  const id = typeof raw === 'string' && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : raw
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : undefined
}

export function siteLabel(site: CatalogSite): string {
  return `${site.name} (${site.siteId}) · ${statusLabels[site.status] ?? site.status}`
}

/** `latest` is omitted while unknown, so the label never guesses currency. */
export function versionLabel(type: { label: string; key: string; version: number }, latest?: number): string {
  const currency = latest === undefined ? '' : type.version >= latest ? ' (última)' : ` (superada; última v${latest})`
  return `${type.label} · ${type.key} · v${type.version}${currency}`
}

export function latestVersion(catalog: Catalog, type: { site: number; key: string }): number | undefined {
  return catalog.types.find(candidate => candidate.site === type.site && candidate.key === type.key)?.version
}

/** Mirrors the server rules to avoid offering choices that will be rejected:
 * new records use a latest version on a writable site where the member edits;
 * existing records keep their pinned version or move forward within the type.
 */
export function definitionChoices(catalog: Catalog, pinned?: CatalogType): CatalogType[] {
  if (!pinned) {
    return catalog.types.filter(type => {
      const site = catalog.sites.find(candidate => candidate.id === type.site)
      return Boolean(site && site.status !== 'archived' && (site.capabilities.includes('pages.create') || site.capabilities.includes('pages.update')))
    })
  }
  const newer = catalog.types.find(type => type.site === pinned.site && type.key === pinned.key && type.version > pinned.version)
  return newer ? [pinned, newer] : [pinned]
}

/** Stored definitions must still satisfy the closed contract; otherwise no form. */
export function readAttributes(input: unknown): Attribute[] | null {
  try { return parseAttributes(input) } catch (error) {
    if (error instanceof DeclarativeError) return null
    throw error
  }
}

export function asValues(input: unknown): Values {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {}
  return Object.fromEntries(Object.entries(input))
}

/** Replaces or removes one value without touching the others. */
export function withValue(values: Values, key: string, value: unknown): Values {
  const entries = Object.entries(values)
  const at = entries.findIndex(([name]) => name === key)
  if (value === undefined) { if (at >= 0) entries.splice(at, 1) }
  else if (at >= 0) entries[at] = [key, value]
  else entries.push([key, value])
  return Object.fromEntries(entries)
}

/* Control drafts. An empty control omits the value. Anything the user typed that
 * is not a valid value is kept as typed, so it is rejected visibly instead of
 * being dropped or coerced.
 */
export const textDraft = (raw: string): string | undefined => raw === '' ? undefined : raw

export function integerDraft(raw: string): number | string | undefined {
  if (raw === '') return undefined
  return /^(?:0|-?[1-9][0-9]*)$/.test(raw) && Number.isSafeInteger(Number(raw)) ? Number(raw) : raw
}

export const booleanDraft = (raw: string): boolean | string | undefined =>
  raw === '' ? undefined : raw === 'true' ? true : raw === 'false' ? false : raw

/** `incomplete` is the browser's badInput: a half typed date reports an empty string. */
export const dateDraft = (raw: string, incomplete: boolean): string | undefined => incomplete ? raw : textDraft(raw)

export function inputText(value: unknown): string {
  if (value === undefined) return ''
  return typeof value === 'string' ? value : JSON.stringify(value)
}

export function describeAttribute(attribute: Attribute): string {
  const parts: string[] = [typeLabels[attribute.type]]
  if (attribute.maxLength !== null) parts.push(`máximo ${attribute.maxLength} caracteres`)
  if (attribute.min !== null) parts.push(`mínimo ${attribute.min}`)
  if (attribute.max !== null) parts.push(`máximo ${attribute.max}`)
  if (attribute.type === 'select') parts.push(`${selectOptions(attribute.options ?? '').length} opciones`)
  parts.push(attribute.required ? 'obligatorio' : 'opcional')
  parts.push(attribute.isPublic ? 'público si se expone y publica' : 'privado')
  return parts.join(' · ')
}

function valueMessage(attribute: Attribute): string {
  const filled = attribute.required ? ', no vacío' : ''
  switch (attribute.type) {
    case 'text': return `Use una sola línea de hasta ${attribute.maxLength} caracteres${filled}.`
    case 'textarea': return `Use hasta ${attribute.maxLength} caracteres, sin caracteres de control${filled}.`
    case 'integer': return `Escriba un número entero entre ${attribute.min ?? -limits.integerBound} y ${attribute.max ?? limits.integerBound}.`
    case 'boolean': return 'Elija Sí o No.'
    case 'date': return 'Indique una fecha real y completa (AAAA-MM-DD).'
    case 'select': return 'Elija una de las opciones configuradas.'
  }
}

export function valueError(attribute: Attribute, values: Values): string | undefined {
  if (!Object.hasOwn(values, attribute.key)) return attribute.required ? 'Campo obligatorio.' : undefined
  try {
    parseValues([attribute], Object.fromEntries([[attribute.key, values[attribute.key]]]))
    return undefined
  } catch (error) {
    if (error instanceof DeclarativeError) return valueMessage(attribute)
    throw error
  }
}

export type ValuesReport = {
  errors: Map<string, string>
  /** Stored or typed keys the selected version does not declare. */
  unknown: string[]
  /** Whole-object rejection, only reported once every field is acceptable. */
  total?: string
  valid: boolean
}

export function valuesReport(attributes: readonly Attribute[], values: Values): ValuesReport {
  const errors = new Map<string, string>()
  for (const attribute of attributes) {
    const error = valueError(attribute, values)
    if (error) errors.set(attribute.key, error)
  }
  const unknown = Object.keys(values).filter(key => !attributes.some(attribute => attribute.key === key))
  let total: string | undefined
  if (!errors.size && !unknown.length) {
    try { parseValues(attributes, values) } catch (error) {
      if (!(error instanceof DeclarativeError)) throw error
      total = `El conjunto de valores supera ${limits.valuesBytes / 1024} KiB. Reduzca los textos.`
    }
  }
  return { errors, unknown, total, valid: !errors.size && !unknown.length && !total }
}

function rejection(check: () => unknown): string | undefined {
  try { check(); return undefined } catch (error) {
    if (error instanceof DeclarativeError) return error.message
    throw error
  }
}

function rowMessage(message: string): string {
  if (/\.key:/.test(message)) return 'la clave debe ser camelCase, de hasta 48 caracteres y no reservada.'
  if (/\.label:/.test(message)) return `la etiqueta debe ser una línea de 1 a ${limits.label} caracteres.`
  if (/\.type:/.test(message)) return 'elija un tipo de campo.'
  if (/\.maxLength:/.test(message)) return `longitud máxima no válida (texto: hasta ${limits.textMaximum}; texto largo: hasta ${limits.textareaMaximum}).`
  if (/min exceeds max/.test(message)) return 'el mínimo no puede superar el máximo.'
  if (/\.min|\.max|min and max/.test(message)) return 'mínimo y máximo deben ser enteros dentro del rango admitido.'
  if (/\.isPublic/.test(message)) return 'la marca «Público» debe ser sí o no.'
  if (/\.options/.test(message)) return `indique de 1 a ${limits.options} opciones distintas, una por línea, sin líneas vacías ni espacios en los extremos (máximo ${limits.option} caracteres).`
  return 'contiene una propiedad no admitida.'
}

/** Problems of a new type version, in the order of the form. Empty means the
 * browser found nothing; the server still decides.
 */
export function definitionProblems(data: { site?: unknown; key?: unknown; version?: unknown; label?: unknown; attributes?: unknown }): string[] {
  const problems: string[] = []
  if (recordId(data.site) === undefined) problems.push('Sitio: seleccione un sitio.')
  if (rejection(() => parseDefinitionKey(data.key))) problems.push('Clave estable: minúsculas, números y guiones; hasta 48 caracteres.')
  const version = data.version
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1 || version > limits.versions) {
    problems.push(`Versión: un entero de 1 a ${limits.versions}.`)
  }
  // The type label follows the same single-line rule as a field label.
  if (rejection(() => parseAttributes([{ key: 'sample', label: data.label, type: 'boolean' }]))) {
    problems.push(`Nombre visible: una línea de 1 a ${limits.label} caracteres.`)
  }
  const rows: unknown[] = Array.isArray(data.attributes) ? data.attributes : []
  if (rows.length < 1 || rows.length > limits.attributes) problems.push(`Campos: añada de 1 a ${limits.attributes}.`)
  const seen = new Set<unknown>()
  rows.forEach((row, index) => {
    const message = rejection(() => parseAttributes([row]))
    if (message) problems.push(`Campo ${index + 1}: ${rowMessage(message)}`)
    const key: unknown = row && typeof row === 'object' ? Reflect.get(row, 'key') : undefined
    if (typeof key === 'string' && key) {
      if (seen.has(key)) problems.push(`Campo ${index + 1}: la clave está repetida.`)
      seen.add(key)
    }
  })
  return problems
}
