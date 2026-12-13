import { randomUUID } from 'node:crypto'
import { APIError, type Field, type PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { transactionDB } from './authority.ts'
import { isStableId } from './composition/model.ts'
import { checkPageTemplate, saveTemplateLink, type DB } from './composition/store.ts'
import { isPublicSourceURL } from '../../../../packages/contracts/public-content-v1.ts'
import { validateLexical, type Reference } from './lexical.ts'
import { settingsIssues } from '../collections/siteSettingsPolicy.ts'
import type { ProfileDefinition } from '../profiles/model.ts'
import { parseProfileData, ProfileDataError } from '../profiles/validate.ts'
import { ComponentPolicyError, validateExternalLink } from '../../../../packages/contracts/components-v1.ts'

function fail(path: string): never { throw new APIError(`Contenido inválido: ${path}`, 400) }
export type { Reference } from './lexical.ts'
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
        if (field.type === 'blocks' && data.blockType === 'governed-image' && data.source === 'external' && typeof data.externalUrl === 'string' && data.externalUrl) {
          try { data.externalUrl = validateExternalLink(data.externalUrl) } catch (error) {
            if (error instanceof ComponentPolicyError) throw new APIError(`Contenido inválido: ${error.message}`, 400)
            throw error
          }
        }
        const schema = field.type === 'array' ? field.fields : field.blocks.find(block => block.slug === row.blockType)?.fields
        if (!schema) fail(field.name + ' bloque desconocido')
        // TER-46/47: the server assigns the stable instance identity of a new
        // component; an existing one keeps the identity the page already gave it.
        if (field.type === 'blocks' && schema.some(item => 'name' in item && item.name === 'instanceId')) {
          data.schemaVersion ??= 1
          if (data.instanceId == null || data.instanceId === '') data.instanceId = randomUUID()
          else if (!isStableId(data.instanceId)) fail(field.name + ' identificador de instancia no válido')
        }
        return draftInput(schema, data)
      })
    }
  }
  return result
}

/** A closed input contract. Draft saves allow absent required values; submit and
 * publish require completeness. No localized fields, populated relations or
 * embedded Lexical uploads/HTML/unchecked references can bypass relationship authorization.
 */
/** TER-46: the linked template travels with the page composition it governs, so
 * authorizeReferences can check both against the template's publications. */
export type TemplateReference = Reference & { composition: { template: number; sections: unknown; complete: boolean } }
const isTemplateReference = (ref: Reference): ref is TemplateReference => ref.collection === 'templates' && 'composition' in ref

/** `effective` (pages): native positions of the components the revision
 * publishes (composition/store.ts effectiveSections, the read-time resolution).
 * References held by any other component are `retained` (TER-47, A3): kept with
 * their site and shape checks, but outside the publication budget and the
 * public-availability requirements. Without it, hidden components are retained.
 * `settings` (site settings): the previous snapshot, for the settings rules (TER-40).
 * `profile` (pages): the resolved definition `profileData` must satisfy
 * (profiles/resolve.ts); without it profile data is rejected. */
export function validateContent(fields: Field[], content: Record<string, unknown>, complete: boolean,
  effective?: Set<number> | null, settings?: { previous?: Record<string, unknown> }, profile?: ProfileDefinition | null): Reference[] {
  const refs: Reference[] = []
  function walk(schema: Field[], data: Record<string, unknown>, prefix = '', strict = complete) {
    const complete = strict
    const named = schema.filter(f => 'name' in f)
    if (Object.keys(data).some(key => !named.some(f => 'name' in f && f.name === key) && !['id', 'blockType', 'blockName'].includes(key))) fail(prefix + 'campo desconocido')
    for (const field of named) {
      if (!('name' in field)) continue
      const value = data[field.name], path = prefix + field.name
      if (value === undefined || value === null || value === '' && ['text', 'textarea', 'date', 'select'].includes(field.type)) {
        if (complete && field.type === 'group') walk(field.fields, {}, path + '.', complete)
        if (field.type === 'json' && profile) try { parseProfileData(profile, null, complete, path) } catch (error) {
          if (error instanceof ProfileDataError) fail(error.message)
          throw error
        }
        if (complete && 'required' in field && field.required) fail(path + ' es obligatorio')
        continue
      }
      if (complete && 'required' in field && field.required && Array.isArray(value) && value.length === 0 &&
        (field.type === 'array' || field.type === 'blocks' || field.type === 'relationship' && field.hasMany)) {
        fail(path + ' es obligatorio: seleccione al menos un elemento')
      }
      if (field.type === 'group') { if (!record(value)) fail(path); walk(field.fields, value, path + '.', complete); continue }
      if (field.type === 'json') {
        if (field.custom?.illapaProfileData !== true || !profile) fail(path + ' requiere un perfil')
        try { refs.push(...parseProfileData(profile, value, complete, path).refs) } catch (error) {
          if (error instanceof ProfileDataError) fail(error.message)
          throw error
        }
        continue
      }
      if (field.type === 'array' || field.type === 'blocks') {
        if (!Array.isArray(value) || value.length > 100) fail(path)
        for (const [index, row] of value.entries()) {
          if (!record(row)) fail(path)
          if (field.type === 'array') {
            const first = refs.length
            walk(field.fields, row, path + '.', complete)
            if (field.custom?.illapaMediaUsageField === 'usage') {
              const usage = row.usage
              const kind = usage === 'document' ? 'document' : usage === 'gallery' || usage === 'social' || usage === 'hero' ? 'image' : undefined
              if (kind) for (const ref of refs.slice(first)) if (ref.collection === 'media') ref.mediaUsage = kind
            }
          }
          else {
            const block = field.blocks.find(b => b.slug === row.blockType)
            if (!block) fail(path)
            const first = refs.length
            // A hidden instance keeps its data without having to be complete;
            // showing it again requires valid content (TER-47).
            walk(block.fields, row, path + '.', complete && row.hidden !== true && (!effective || effective.has(index)))
            // Page components (instance fields): mark what the composition publishes.
            if (prefix === '' && block.fields.some(item => 'name' in item && item.name === 'instanceId')) {
              const retained = effective ? !effective.has(index) : row.hidden === true
              for (const ref of refs.slice(first)) { ref.section = index; if (retained) ref.retained = true }
            }
          }
        }
        continue
      }
      if (field.type === 'relationship' && field.custom?.illapaProfileDefinition === true) {
        // Resolved and checked against the page site by profiles/resolve.ts.
        if (!(typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) fail(path)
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
          const mediaKind = field.custom?.illapaMediaKind
          if (mediaKind !== undefined && (target !== 'media' || mediaKind !== 'image' && mediaKind !== 'document')) fail(path)
          refs.push({ collection: target, id: String(id), path, ...(mediaKind ? { mediaUsage: mediaKind as string } : {}),
            ...(field.custom?.illapaApprovedMedia === true ? { approvedMedia: true } : {}) })
        }
        continue
      }
      if (field.type === 'richText') {
        try { refs.push(...validateLexical(value, path, complete)) } catch { fail(path + ' contenido enriquecido no permitido') }
        continue
      }
      if (field.type === 'checkbox') {
        if (typeof value !== 'boolean') fail(path)
      } else if (field.type === 'number') {
        if (typeof value !== 'number' || !Number.isFinite(value) || (field.custom?.illapaDecimal !== true && !Number.isInteger(value)) || field.min !== undefined && value < field.min || field.max !== undefined && value > field.max) fail(path)
      } else if (field.type === 'select') {
        if (!field.options.some(option => (typeof option === 'string' ? option : option.value) === value)) fail(path)
      } else if (field.type === 'text' || field.type === 'textarea' || field.type === 'date') {
        if (typeof value !== 'string' || value.length > 50000 || complete && field.required && !value.trim() || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) || field.type === 'date' && !Number.isFinite(Date.parse(value))) fail(path)
        // Source URLs are republished anonymously: never accept embedded credentials.
        if (field.name === 'url' && !isPublicSourceURL(value)) fail(path + ' requiere una URL HTTP(S) sin credenciales ni espacios')
      } else fail(path + ' tipo no admitido')
    }
  }
  walk(fields, content)
  if (settings) settingsIssues(content, complete, fail, settings.previous)
  const template = refs.find(ref => ref.collection === 'templates' && ref.path === 'template')
  if (template) Object.assign(template, { composition: { template: Number(template.id), sections: content.sections, complete } })
  // The public projection exposes one hero and one social image per document.
  if (Array.isArray(content.mediaReferences)) for (const usage of ['hero', 'social']) {
    if (content.mediaReferences.filter(row => record(row) && row.usage === usage).length > 1) fail(`mediaReferences admite un solo uso ${usage}`)
  }
  // Public route projection may add a root, the current route and up to 20
  // ancestors to the published relations. Keep the total below its 200-row bound.
  // Every linkable reference counts, retained ones too: the published index holds
  // them all (saveReferences, R2-2), because a template publication can make a
  // retained component effective again without republishing the page.
  if (complete && refs.filter(ref => ref.collection !== 'media' && ref.collection !== 'templates').length > 178) {
    fail('demasiadas referencias publicables (máximo 178)')
  }
  if (complete && record(content.cta) && Object.values(content.cta).some(value => typeof value === 'string' && value.trim())) {
    for (const key of ['label', 'commercialReference', 'verificationEvidence']) if (typeof content.cta[key] !== 'string' || !(content.cta[key] as string).trim()) fail('cta.' + key)
  }
  return refs
}

export async function authorizeReferences(req: PayloadRequest, refs: Reference[], site: number, collection: string, id: string, published = false, mediaPublished = false) {
  const db = await transactionDB(req)
  for (const ref of refs) {
    if (ref.collection === 'templates') {
      // Global templates have no site: they are checked against their publications.
      if (collection !== 'pages' || !isTemplateReference(ref)) throw new APIError('Referencia de plantilla no admitida', 400)
      await checkPageTemplate(db as unknown as DB, { template: ref.composition.template, page: id || null, sections: ref.composition.sections,
        complete: ref.composition.complete, publishing: published })
      continue
    }
    if (ref.retained) {
      // Retained editorial data (A3): same site and shape, whatever its public
      // availability (a withdrawn medium or an unpublished target may stay in a
      // hidden component). It is never projected while it is not effective.
      const found = ref.collection === 'media'
        ? await db.execute<{ kind: string }>(sql`SELECT kind FROM media WHERE id = ${ref.id} AND site_id = ${site} AND revision IS NOT NULL`)
        : await db.execute<{ kind: string }>(sql`SELECT collection AS kind FROM editorial_resources WHERE collection = ${ref.collection} AND document_id = ${ref.id} AND site_id = ${site}`)
      if (!found.rows.length || ref.collection === 'media' && ref.mediaUsage && found.rows[0].kind !== ref.mediaUsage) {
        throw new APIError(ref.collection === 'media' ? 'Medio no disponible para este sitio o uso' : 'Referencia no disponible en este sitio', 400)
      }
      continue
    }
    if (ref.collection === 'media') {
      const media = await db.execute<{ kind: string }>(sql`SELECT kind FROM available_media WHERE id = ${ref.id} AND site_id = ${site}
        AND state IN ('draft','in-review','approved','published')
        AND (NOT ${ref.approvedMedia === true} OR state IN ('approved','published'))
        AND (${mediaPublished} = false OR state = 'published')`)
      if (!media.rows.length || ref.mediaUsage && media.rows[0].kind !== ref.mediaUsage) {
        throw new APIError('Medio no disponible para este sitio o uso', mediaPublished ? 409 : 400)
      }
      continue
    }
    const result = await db.execute(sql`SELECT document_id FROM editorial_resources WHERE collection = ${ref.collection} AND document_id = ${ref.id} AND site_id = ${site}`)
    if (!result.rows.length) throw new APIError('Referencia no disponible en este sitio', 400)
    if (ref.path === 'parent' && ref.collection === collection) {
      if (ref.id === id) throw new APIError('Un término no puede ser su propio padre', 400)
      const ancestors = await db.execute<{ id: string }>(sql`WITH RECURSIVE ancestors(id) AS (
        SELECT ${ref.id}::text UNION SELECT l.target_id FROM content_links l JOIN ancestors a ON l.document_id = a.id
        WHERE l.collection = ${collection} AND l.target_collection = ${collection} AND l.field_path = 'parent'
      ) SELECT id FROM ancestors LIMIT 21`)
      if (ancestors.rows.some(row => row.id === id)) throw new APIError('La jerarquía contiene un ciclo', 400)
      if (ancestors.rows.length === 21) throw new APIError('La jerarquía supera 20 ancestros', 400)
    }
    if (published) {
      const target = ref.collection === 'categories'
        ? await db.execute(sql`SELECT 1 FROM categories WHERE id = ${ref.id} AND site_id = ${site} AND _status = 'published'`)
        : ref.collection === 'tags'
          ? await db.execute(sql`SELECT 1 FROM tags WHERE id = ${ref.id} AND site_id = ${site} AND _status = 'published'`)
          : await db.execute(sql`SELECT 1 FROM route_claims WHERE collection = ${ref.collection} AND document_id = ${ref.id} AND site_id = ${site} AND state = 'published'`)
      if (!target.rows.length) throw new APIError(`Publique primero el contenido relacionado: ${ref.collection} #${ref.id}`, 409)
    }
  }
}

/** Ledger of the revision `version` written or published in this transaction.
 * Both slots keep EVERY editorial reference of the revision, retained ones
 * included (R2-2): which components are effective is decided at read time by
 * the latest template publication (resolveComposition), so a restored slot, a
 * recovered anchor or fixed → flexible must find its links without republishing
 * the page. The index is a lookup, never an exposure list; its consumers filter
 * explicitly:
 *   - public/v1.ts and v2.ts resolve a link only when the projection of an
 *     effective component asks for it (hidden or inactive components are never
 *     projected), and only to published routes of the same active site;
 *   - listings, categories, terms, related hubs and route stability filter by
 *     top-level field paths (primaryCategory, categories, tags, parent, the
 *     relationship named like its collection); component references are always
 *     `sections.…` paths and never match them;
 *   - "in use" checks (term parent, workspace inbound list) see retained links
 *     too, which is the conservative answer: they can become effective again. */
export async function saveReferences(req: PayloadRequest, refs: Reference[], collection: string, id: string, slot: 'draft' | 'published', version: string) {
  const db = await transactionDB(req)
  await db.execute(sql`DELETE FROM content_links WHERE collection = ${collection} AND document_id = ${id} AND slot = ${slot}`)
  // This ledger has an FK to editorial_resources. Media relations are stored in
  // Payload's native versioned relationship tables and checked above against
  // the effective media view at every workflow transition.
  // TER-46: the page ↔ template ledger follows the same draft/published slots.
  if (collection === 'pages') {
    const linked = refs.find(isTemplateReference)
    const site = (await db.execute<{ site_id: number }>(sql`SELECT site_id FROM editorial_resources WHERE collection = 'pages' AND document_id = ${id}`)).rows[0]
    if (!site) throw new APIError('Editorial resource unavailable', 403)
    await saveTemplateLink(db as unknown as DB, id, slot, Number(site.site_id), version, linked ? linked.composition.template : null, linked?.composition.sections)
  }
  for (const ref of refs) if (ref.collection !== 'media' && ref.collection !== 'templates') await db.execute(sql`INSERT INTO content_links (collection, document_id, slot, target_collection, target_id, field_path)
    VALUES (${collection}, ${id}, ${slot}, ${ref.collection}, ${ref.id}, ${ref.path}) ON CONFLICT DO NOTHING`)
}
