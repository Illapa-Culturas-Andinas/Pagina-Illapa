import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { declarativeFingerprint } from '../declarative/evidence'
import { declarativeModel, publicFields } from '../declarative/lifecycle'
import { definitionAttributes } from '../declarative/publication'
import { DeclarativeError, parseValues, type Attribute } from '../declarative/schema'
import { isPublicRecordsV1, isPublicRecordV1, type DeclarativeRecordItem, type PublicRecordsV1, type PublicRecordV1 } from './declarative-contract'
import { activeSite } from './evidence'
import { PublicReadError } from './query'
import { publicSnapshot, type PublicContext } from './snapshot'

type Row = { entry: number; revision: string; definition: number; type_version: number; snapshot: unknown; content_hash: string; site_id: number }

/** Versions of `type` on `site` whose latest governed decision is `enable`. */
async function exposedVersions(ctx: PublicContext, site: number, type: string) {
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<{ id: number }>(sql`SELECT d.id FROM declarative_definitions d
    JOIN LATERAL (SELECT decision FROM declarative_exposures x WHERE x.definition_id = d.id ORDER BY x.id DESC LIMIT 1) x ON x.decision = 'enable'
    WHERE d.site_id = ${site} AND d.key = ${type}`)
  return rows.map(row => row.id)
}

/** Records whose latest lifecycle decision is a publication of a revision
 * written against an exposed version. Withdrawal and archival end it. */
async function publishedRows(ctx: PublicContext, site: number, versions: number[], filter: ReturnType<typeof sql>, page: ReturnType<typeof sql>) {
  await ctx.checkBudget()
  const { rows } = await ctx.db.execute<Row>(sql`
    WITH publication AS (
      SELECT DISTINCT ON (e.document_id) e.document_id, e.version_id, e.action FROM editorial_events e
      JOIN editorial_resources r ON r.collection = e.collection AND r.document_id = e.document_id AND r.site_id = ${site}
      WHERE e.collection = ${declarativeModel} AND e.action IN ('publish', 'withdraw', 'archive')
      ORDER BY e.document_id, e.id DESC)
    SELECT en.id AS entry, p.version_id AS revision, ev.definition_id AS definition, d.version::integer AS type_version,
      ev.snapshot, rv.content_hash, rv.site_id
    FROM publication p
    JOIN declarative_entries en ON en.id::text = p.document_id AND en.site_id = ${site}
    JOIN declarative_events ev ON ev.collection = ${declarativeModel} AND ev.document_id = en.id AND ev.revision::text = p.version_id
    JOIN declarative_definitions d ON d.id = ev.definition_id AND d.site_id = ${site}
    JOIN editorial_revisions rv ON rv.collection = ${declarativeModel} AND rv.document_id = p.document_id AND rv.version_id = p.version_id
    WHERE p.action = 'publish' AND ev.definition_id = ANY(${`{${versions.join(',')}}`}::integer[]) ${filter}
    ORDER BY en.id ${page}`)
  return rows
}

/** Rebuilds one public item from immutable evidence, or fails closed. */
async function project(ctx: PublicContext, site: number, row: Row, schemas: Map<number, Attribute[]>): Promise<DeclarativeRecordItem> {
  const revision = Number(row.revision)
  if (row.site_id !== site || !Number.isSafeInteger(revision) || row.content_hash !== declarativeFingerprint({
    site, entry: row.entry, revision, definition: row.definition, values: row.snapshot })) throw new PublicReadError(503)
  let attributes = schemas.get(row.definition)
  if (!attributes) {
    await ctx.checkBudget()
    try { attributes = await definitionAttributes(ctx.db, row.definition) } catch { throw new PublicReadError(503) }
    schemas.set(row.definition, attributes)
  }
  let values: ReturnType<typeof parseValues>
  try { values = parseValues(attributes, row.snapshot) } catch (error) {
    if (error instanceof DeclarativeError) throw new PublicReadError(503)
    throw error
  }
  return { id: String(row.entry), typeVersion: row.type_version, fields: publicFields(attributes, values) as DeclarativeRecordItem['fields'] }
}

export async function projectRecords(ctx: PublicContext, siteId: string, type: string, page: number, limit: number): Promise<PublicRecordsV1> {
  const { id: site } = await activeSite(ctx, siteId)
  const versions = await exposedVersions(ctx, site, type)
  // An unknown, private or fully withdrawn type is indistinguishable.
  if (!versions.length) throw new PublicReadError(404)
  const rows = await publishedRows(ctx, site, versions, sql``, sql`LIMIT ${limit + 1} OFFSET ${(page - 1) * limit}`)
  const more = rows.length > limit
  const schemas = new Map<number, Attribute[]>()
  const items: DeclarativeRecordItem[] = []
  for (const row of rows.slice(0, limit)) items.push(await project(ctx, site, row, schemas))
  const result = { schemaVersion: 1 as const, siteId, type, page, nextPage: more && page < 100 ? page + 1 : null, truncated: more && page === 100, items }
  if (!isPublicRecordsV1(result)) throw new PublicReadError(503)
  return result
}

export async function projectRecord(ctx: PublicContext, siteId: string, type: string, id: number): Promise<PublicRecordV1> {
  const { id: site } = await activeSite(ctx, siteId)
  const versions = await exposedVersions(ctx, site, type)
  if (!versions.length) throw new PublicReadError(404)
  const [row] = await publishedRows(ctx, site, versions, sql`AND en.id = ${id}`, sql`LIMIT 1`)
  if (!row) throw new PublicReadError(404)
  const result = { schemaVersion: 1 as const, siteId, type, ...await project(ctx, site, row, new Map()) }
  if (!isPublicRecordV1(result)) throw new PublicReadError(503)
  return result
}

export const readRecords = (payload: Payload, query: { siteId: string; type: string; page: number; limit: number }) =>
  publicSnapshot(payload, ctx => projectRecords(ctx, query.siteId, query.type, query.page, query.limit))
export const readRecord = (payload: Payload, query: { siteId: string; type: string; id: number }) =>
  publicSnapshot(payload, ctx => projectRecord(ctx, query.siteId, query.type, query.id))
