/** HU-03 (RF-08, RF-11) · Reordering the components of a page is reordering
 * its `sections` array: the stored order is what `resolveComposition` and the
 * public read apply. Pure functions shared by the buttons (up, down, to the
 * end) and by drag and drop, so both always produce the same revision.
 * An invalid or empty move returns the same array (nothing to save). */

const position = (value: number, length: number) => Number.isInteger(value) && value >= 0 && value < length

/** Moves the row at `from` to `to`; the rows in between shift by one. */
export function moveRow<T>(rows: readonly T[], from: number, to: number): readonly T[] {
  if (!position(from, rows.length) || !position(to, rows.length) || from === to) return rows
  const next = [...rows]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** Moves a member of a group to another place of the same group. `group` holds
 * the indexes of its members in `rows`, in stored order (the local components
 * of one template position). The members are dealt again over those same
 * indexes: every other row keeps its index. */
export function moveInGroup<T>(rows: readonly T[], group: readonly number[], from: number, to: number): readonly T[] {
  if (group.some((index, at) => !position(index, rows.length) || at > 0 && index <= group[at - 1])) return rows
  const order = moveRow(group, from, to)
  if (order === group) return rows
  const next = [...rows]
  group.forEach((index, at) => { next[index] = rows[order[at]] })
  return next
}
