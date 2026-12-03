/** Page positions count available rows only, so withdrawn content never leaves a
 * gap. Reading stops after one available row beyond the page, which proves that
 * a next page exists without projecting it.
 */
export async function availableWindow<Row>({ offset, limit, batchSize, fetchBatch, availableIn }: {
  offset: number
  limit: number
  batchSize: number
  /** Rows strictly after the previous one, in a stable order. */
  fetchBatch: (after: Row | undefined) => Promise<Row[]>
  availableIn: (rows: Row[]) => Promise<(row: Row) => boolean>
}): Promise<{ selected: Row[]; more: boolean }> {
  const selected: Row[] = []
  let available = 0
  let last: Row | undefined
  while (true) {
    const rows = await fetchBatch(last)
    const isAvailable = await availableIn(rows)
    for (const row of rows) {
      if (!isAvailable(row)) continue
      if (available >= offset + limit) return { selected, more: true }
      if (available >= offset) selected.push(row)
      available++
    }
    if (rows.length < batchSize) return { selected, more: false }
    last = rows[rows.length - 1]
  }
}
