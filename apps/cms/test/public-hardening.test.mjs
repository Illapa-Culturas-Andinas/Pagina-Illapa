import assert from 'node:assert/strict'
import { test } from 'node:test'
import Ajv from 'ajv'
import { openapi } from '../../../packages/contracts/public-v1.openapi.mjs'
import { isPublicContentV1, isPublicSourceURL } from '../src/public/contract.ts'
import { availableWindow } from '../src/public/window.ts'
import { withinDeadline } from '../src/public/deadline.ts'
import { publicFixtures } from './public-fixtures.ts'

const ajv = new Ajv({ strict: false, allErrors: true, validateFormats: false })
const content = ajv.compile({ ...openapi, $ref: '#/components/schemas/PublicContentV1' })
const article = url => ({ ...publicFixtures[3], details: { ...publicFixtures[3].details,
  sources: [{ label: 'Source', url, consultedAt: '2026-01-01' }] } })

test('public source URLs never carry credentials, and runtime and OpenAPI agree', () => {
  for (const url of ['https://example.test/a?b=1#c', 'HTTP://example.test', 'https://example.test:8443/x@y', 'https://[::1]/']) {
    assert.equal(isPublicSourceURL(url), true, url)
    assert.equal(isPublicContentV1(article(url)), true, url)
    assert.equal(content(article(url)), true, url)
  }
  for (const url of ['https://user:secret@example.test/private', 'https://user@example.test', 'https://:secret@example.test',
    'https://', 'https:///path', 'https:example.test', 'https:\\\\example.test', 'https://example.test\\@other.test',
    ' https://example.test', 'https://example.test/a b', 'ftp://example.test', 'javascript:alert(1)', '',
    'https://example.test:bad/', 'https://example.test:123456/', 'https://[::1', 'https://ex[ample.test/', 'https://a:b:c/']) {
    assert.equal(isPublicSourceURL(url), false, url)
    assert.equal(isPublicContentV1(article(url)), false, url)
    assert.equal(content(article(url)), false, url)
  }
})

// Rows are 1..total in order; `hidden` mimics routes whose media was withdrawn.
async function page(total, offset, limit, hidden = () => false) {
  const batches = []
  const result = await availableWindow({ offset, limit, batchSize: 50,
    fetchBatch: async after => {
      batches.push(after ?? 0)
      return Array.from({ length: Math.min(50, total - (after ?? 0)) }, (_, at) => (after ?? 0) + at + 1)
    },
    availableIn: async () => row => !hidden(row),
  })
  return { ...result, batches: batches.length }
}

test('listing positions skip withdrawn rows across batches without gaps', async () => {
  const withdrawn = row => row <= 60
  const first = await page(130, 0, 25, withdrawn)
  assert.deepEqual([first.selected[0], first.selected.at(-1), first.selected.length, first.more], [61, 85, 25, true])
  const last = await page(130, 50, 25, withdrawn)
  assert.deepEqual([last.selected[0], last.selected.at(-1), last.selected.length, last.more], [111, 130, 20, false])
  const beyond = await page(130, 75, 25, withdrawn)
  assert.deepEqual([beyond.selected, beyond.more], [[], false])
  assert.deepEqual((await page(120, 0, 10, () => true)).selected, [])
})

test('the exposed window distinguishes its cutoff from the real end', async () => {
  for (const [total, more] of [[2499, false], [2500, false], [2501, true]]) {
    const result = await page(total, 99 * 25, 25)
    assert.equal(result.selected.length, Math.min(25, total - 2475))
    assert.equal(result.more, more, String(total))
  }
})

test('exact batch multiples end without a false next page and stop reading early', async () => {
  assert.deepEqual((await page(50, 25, 25)).more, false)
  assert.equal((await page(1000, 0, 10)).batches, 1)
  assert.deepEqual((await page(0, 0, 10)).selected, [])
})

test('the response deadline holds when the underlying work never settles or fails late', async () => {
  const started = Date.now()
  await assert.rejects(withinDeadline(new Promise(() => {}), Date.now() + 20), error => error.status === 503)
  assert.ok(Date.now() - started < 2000)
  let fail
  const late = new Promise((_, reject) => { fail = reject })
  await assert.rejects(withinDeadline(late, Date.now() + 5), error => error.status === 503)
  fail(new Error('late driver failure'))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(await withinDeadline(Promise.resolve('ok'), Date.now() + 1000), 'ok')
  await assert.rejects(withinDeadline(Promise.reject(new Error('cause')), Date.now() + 1000), /cause/)
})
