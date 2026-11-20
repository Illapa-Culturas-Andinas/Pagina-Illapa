import { APIError, type Field, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { transactionDB } from './authority'

function fail(path: string): never { throw new APIError(`Contenido inválido: ${path}`, 400) }
export type Reference = { collection: string; id: string; path: string }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)

/** Array/block row IDs belong to Payload, not the client. Do not let a request
 * select another document's physical row identity. Approved server snapshots
 * retain their stored IDs when published; only draft input is sanitized here.
 */
export function draftInput(fields: Field[], input: Record<string, unknown>): Record<string, unknown> {
  const result = { ...input }
  for (const field of fields) {
    if (!('name' in field)) continue
    const value = result[field.name]
    if (field.type === 'group' && record(value)) result[field.name] = draftInput(field.fields, value)
    if ((field.type === 'array' || field.type === 'blocks') && Array.isArray(value)) {
      result[field.name] = value.map(row => {
        if (!record(row)) return row
        const data = { ...row }; delete data.id
        const schema = field.type === 'array' ? field.fields : field.blocks.find(block => block.slug === row.blockType)?.fields ?? []
        return draftInput(schema, data)
      })
    }
  }
  return result
}

/** A closed input contract. Draft saves allow absent required values; submit and
 * publish require completeness. No localized fields, populated relations or
 * embedded Lexical uploads/HTML/URLs can bypass relationship authorization.
 */
export function validateContent(fields: Field[], content: Record<string, unknown>, complete: boolean): Reference[] {
  const refs: Reference[] = []
  function walk(schema: Field[], data: Record<string, unknown>, prefix = '') {
    const named = schema.filter(f => 'name' in f)
    if (Object.keys(data).some(key => !named.some(f => 'name' in f && f.name === key) && !['id', 'blockType', 'blockName'].includes(key))) fail(prefix + 'campo desconocido')
    for (const field of named) {
      if (!('name' in field)) continue
      const value = data[field.name], path = prefix + field.name
      if (value === undefined || value === null || value === '') {
        if (complete && field.type === 'group') walk(field.fields, {}, path + '.')
        if (complete && 'required' in field && field.required) fail(path + ' es obligatorio')
        continue
      }
      if (field.type === 'group') { if (!record(value)) fail(path); walk(field.fields, value, path + '.'); continue }
      if (field.type === 'array' || field.type === 'blocks') {
        if (!Array.isArray(value) || value.length > 100) fail(path)
        for (const row of value) {
          if (!record(row)) fail(path)
          if (field.type === 'array') walk(field.fields, row, path + '.')
          else {
            const block = field.blocks.find(b => b.slug === row.blockType)
            if (!block) fail(path)
            walk(block.fields, row, path + '.')
          }
        }
        continue
      }
      if (field.type === 'relationship') {
        const values = field.hasMany ? value : [value]
        if (!Array.isArray(values) || values.length > 100) fail(path)
        for (const item of values) {
          const polymorphic = Array.isArray(field.relationTo)
          const target = polymorphic && record(item) ? item.relationTo : field.relationTo
          const id = polymorphic && record(item) ? item.value : item
          if (typeof target !== 'string' || polymorphic && !(field.relationTo as string[]).includes(target) ||
            !(typeof id === 'number' && Number.isSafeInteger(id) && id > 0 || typeof id === 'string' && /^[1-9]\d*$/.test(id))) fail(path)
          refs.push({ collection: target, id: String(id), path })
        }
        continue
      }
      if (field.type === 'richText') { validateLexical(value, path, complete); continue }
      if (field.type === 'number') {
        if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || field.min !== undefined && value < field.min || field.max !== undefined && value > field.max) fail(path)
      } else if (field.type === 'select') {
        if (!field.options.some(option => (typeof option === 'string' ? option : option.value) === value)) fail(path)
      } else if (field.type === 'text' || field.type === 'textarea' || field.type === 'date') {
        if (typeof value !== 'string' || value.length > 50000 || complete && field.required && !value.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) || field.type === 'date' && !Number.isFinite(Date.parse(value))) fail(path)
        if (field.name === 'url') {
          try { if (!['http:', 'https:'].includes(new URL(value).protocol)) fail(path) } catch { fail(path + ' requiere una URL HTTP(S)') }
        }
      } else fail(path + ' tipo no admitido')
    }
  }
  walk(fields, content)
  if (complete && record(content.cta) && Object.values(content.cta).some(value => typeof value === 'string' && value.trim())) {
    for (const key of ['label', 'commercialReference', 'verificationEvidence']) if (typeof content.cta[key] !== 'string' || !(content.cta[key] as string).trim()) fail('cta.' + key)
  }
  return refs
}

function validateLexical(value: unknown, path: string, complete: boolean) {
  if (!record(value) || !record(value.root) || value.root.type !== 'root') fail(path)
  let count = 0
  let meaningful = false
  function node(item: unknown, depth: number) {
    if (!record(item) || ++count > 5000 || depth > 30 || typeof item.type !== 'string' ||
      !['root', 'paragraph', 'text', 'heading', 'quote', 'list', 'listitem', 'linebreak'].includes(item.type) ||
      Object.keys(item).some(key => !['type', 'version', 'children', 'direction', 'format', 'indent', 'text', 'detail', 'mode', 'style', 'tag', 'listType', 'start', 'value', 'checked', 'textFormat', 'textStyle'].includes(key)) ||
      'style' in item && item.style !== '' || 'textStyle' in item && item.textStyle !== '') fail(path)
    if (item.type === 'text' && (typeof item.text !== 'string' || item.text.length > 50000)) fail(path)
    if (typeof item.text === 'string' && item.text.trim()) meaningful = true
    if (item.version !== 1 || item.direction !== undefined && ![null, 'ltr', 'rtl'].includes(item.direction as string | null) ||
      item.indent !== undefined && (typeof item.indent !== 'number' || !Number.isInteger(item.indent) || item.indent < 0 || item.indent > 20) ||
      item.type === 'heading' && !['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(String(item.tag)) ||
      item.type === 'list' && (!['ol', 'ul'].includes(String(item.tag)) || !['number', 'bullet', 'check'].includes(String(item.listType)))) fail(path)
    if (item.children !== undefined) {
      if (!Array.isArray(item.children)) fail(path)
      item.children.forEach(child => node(child, depth + 1))
    }
  }
  node(value.root, 0)
  if (complete && !meaningful) fail(path + ' requiere texto')
}

export async function authorizeReferences(req: PayloadRequest, refs: Reference[], site: number, collection: string, id: string, published = false) {
  const db = await transactionDB(req)
  for (const ref of refs) {
    const result = await db.execute(sql`SELECT document_id FROM editorial_resources WHERE collection = ${ref.collection} AND document_id = ${ref.id} AND site_id = ${site}`)
    if (!result.rows.length) throw new APIError('Referencia no disponible en este sitio', 400)
    if (ref.path === 'parent' && ref.collection === collection) {
      if (ref.id === id) throw new APIError('Un destino no puede ser su propio padre', 400)
      const cycle = await db.execute(sql`WITH RECURSIVE ancestors(id) AS (
        SELECT ${ref.id}::text UNION SELECT l.target_id FROM content_links l JOIN ancestors a ON l.document_id = a.id
        WHERE l.collection = 'destinations' AND l.target_collection = 'destinations' AND l.field_path = 'parent'
      ) SELECT id FROM ancestors WHERE id = ${id}`)
      if (cycle.rows.length) throw new APIError('La jerarquía de destinos contiene un ciclo', 400)
    }
    if (published) {
      const target = await db.execute(sql`SELECT document_id FROM route_claims WHERE collection = ${ref.collection} AND document_id = ${ref.id} AND site_id = ${site} AND state = 'published'`)
      if (!target.rows.length) throw new APIError(`Publique primero el contenido relacionado: ${ref.collection} #${ref.id}`, 409)
    }
  }
}

export async function saveReferences(req: PayloadRequest, refs: Reference[], collection: string, id: string, slot: 'draft' | 'published') {
  const db = await transactionDB(req)
  await db.execute(sql`DELETE FROM content_links WHERE collection = ${collection} AND document_id = ${id} AND slot = ${slot}`)
  for (const ref of refs) await db.execute(sql`INSERT INTO content_links (collection, document_id, slot, target_collection, target_id, field_path)
    VALUES (${collection}, ${id}, ${slot}, ${ref.collection}, ${ref.id}, ${ref.path}) ON CONFLICT DO NOTHING`)
}
