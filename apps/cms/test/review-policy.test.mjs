import assert from 'node:assert/strict'
import test from 'node:test'
import { quorumReached } from '../src/editorial/reviewPolicy.ts'

test('review quorum counts distinct people and rejects invalid thresholds', () => {
  for (const value of [0, 1.5, 9, NaN]) assert.throws(() => quorumReached(value, [], 1))
  assert.equal(quorumReached(2, [], 1), 'in-review')
  assert.equal(quorumReached(2, [1], 1), 'duplicate')
  assert.equal(quorumReached(2, [1], 2), 'approved')
})
