/** Stable client keys of component rows: the instance identity, or a client key
 * for a component not yet saved, carried over when its data is edited, so that
 * reordering keeps the state (expanded, focus) of each card. Keyed by the row
 * object; never sent to the server. */
type Row = Record<string, unknown>
const clientKeys = new WeakMap<object, string>()
let clientKeyCount = 0
const text = (value: unknown) => typeof value === 'string' && value !== '' ? value : null

export const rowKey = (row: Row) => text(row.instanceId) ?? clientKeys.get(row) ?? (() => {
  const key = `nuevo-${++clientKeyCount}`; clientKeys.set(row, key); return key
})()
export const keepKey = (from: Row | undefined, to: Row) => { const key = from && clientKeys.get(from); if (key) clientKeys.set(to, key) }

/** Readable name of a component instance from its own data (never invented). */
export function instanceName(row: Row): string | null {
  for (const key of ['text', 'title', 'heading', 'label', 'question']) {
    const value = text(row[key])
    if (value) return value.length > 80 ? value.slice(0, 79) + '…' : value
  }
  const items = Array.isArray(row.items) ? row.items : Array.isArray(row.stages) ? row.stages : null
  if (items?.length) return `${items.length} ${items.length === 1 ? 'elemento' : 'elementos'}`
  return null
}
