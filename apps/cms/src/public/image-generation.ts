import { createHash } from 'node:crypto'

/** Opaque URL generation for one approved route snapshot, not a storage key. */
export function imageGeneration(siteId: string, pathname: string, versionId: string, contentHash: string): string {
  return createHash('sha256').update(JSON.stringify([siteId, pathname, versionId, contentHash])).digest('hex').slice(0, 32)
}
