export type InsertableType = { slug: string; label: string; description?: string }

/** From this many compatible types the selector offers a text filter. */
export const filterThreshold = 5
const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Filters the types already supplied by the registry; order and slugs are untouched.
 * Case and accents are ignored; label, slug and description are searched. */
export function filterTypes(types: InsertableType[], query: string): InsertableType[] {
  const needle = normalize(query.trim())
  return needle ? types.filter(item => normalize(`${item.label} ${item.slug} ${item.description ?? ''}`).includes(needle)) : types
}
