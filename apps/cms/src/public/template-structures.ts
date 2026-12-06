import { isTemplateStructure, type TemplateStructure } from '../editorial/composition/model.ts'

/** TER-46/47 · Verified template structures by `id:version:hash`, shared by the
 * process. A publication is immutable (DB trigger) and the current version and
 * hash are re-read inside every request's MVCC snapshot, so an entry can never
 * serve a superseded structure. Publishing a template additionally evicts that
 * template's entries (invalidateTemplateCache); capacity evicts the oldest.
 *
 * A read resolves its structures into its own snapshot map first (M2): once a
 * structure is in it, an eviction by another request (publication in this
 * process, capacity) can no longer take it away while the read waits for the
 * structures it still has to load. The shared map only saves loads. */
const shared = new Map<string, TemplateStructure>()
const capacity = 256
export const templateKey = (template: number | string, version: number, hash: string) => `${template}:${version}:${hash}`
export function invalidateTemplateCache(template: number) {
  for (const key of [...shared.keys()]) if (key.startsWith(`${template}:`)) shared.delete(key)
}
export const templateCacheSize = () => shared.size

export type CurrentPublication = { version: number; hash: string }
export type LoadedStructure = { template_id: number | string; version: number | string; structure_hash: string; structure: unknown }

/** The structure of each current publication for one snapshot. `local` belongs
 * to that snapshot; `load` reads the misses in the same snapshot. Returns only
 * verified structures; a template absent from the result is unavailable. */
export async function snapshotStructures(current: Map<number, CurrentPublication>, local: Map<string, TemplateStructure>,
  load: (misses: [number, CurrentPublication][]) => Promise<LoadedStructure[]>, invalid: () => never): Promise<Map<number, TemplateStructure>> {
  for (const [id, item] of current) {
    const key = templateKey(id, item.version, item.hash)
    if (local.has(key)) continue
    const hit = shared.get(key)
    if (hit) local.set(key, hit)
  }
  const misses = [...current.entries()].filter(([id, item]) => !local.has(templateKey(id, item.version, item.hash)))
  if (misses.length) {
    for (const row of await load(misses)) {
      if (!isTemplateStructure(row.structure)) invalid()
      const key = templateKey(row.template_id, Number(row.version), row.structure_hash)
      local.set(key, row.structure)
      if (shared.size >= capacity) shared.delete(shared.keys().next().value!)
      shared.set(key, row.structure)
    }
  }
  const result = new Map<number, TemplateStructure>()
  for (const [id, item] of current) {
    const structure = local.get(templateKey(id, item.version, item.hash))
    if (structure) result.set(id, structure)
  }
  return result
}
