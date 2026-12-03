/** Each successful vote counts once in the current submission round. */
export function quorumReached(required: number, previous: readonly number[], actor: number) {
  if (!Number.isInteger(required) || required < 1 || required > 8) throw new Error('Invalid reviewer quorum')
  if (previous.includes(actor)) return 'duplicate'
  return new Set([...previous, actor]).size >= required ? 'approved' : 'in-review'
}
