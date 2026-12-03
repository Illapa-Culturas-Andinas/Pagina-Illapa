/** TER-42 evidence of declarative revisions (server only). */
import { createHash } from 'node:crypto'
import { declarativeModel } from './lifecycle.ts'

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, canonical(item)]))
  }
  return value
}

/** Fingerprint of one record revision. Stored once in `editorial_revisions` and
 * recomputed from the immutable snapshot on every review, publication and
 * public read. Changing this function invalidates stored evidence: never do it.
 */
export function declarativeFingerprint(input: { site: number; entry: number; revision: number; definition: number; values: unknown }): string {
  const { site, entry, revision, definition, values } = input
  return createHash('sha256').update(JSON.stringify(canonical({ model: declarativeModel, site, entry, revision, definition, values }))).digest('hex')
}
