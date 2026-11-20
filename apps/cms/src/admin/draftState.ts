/** Stable comparison includes the entire tree and preserves array/node order. */
export function snapshot(value: unknown): string {
  function canonical(item: unknown): unknown {
    if (Array.isArray(item)) return item.map(canonical)
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, value]) => [key, canonical(value)]))
    return item
  }
  return JSON.stringify(canonical(value))
}
