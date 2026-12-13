import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { after, test } from 'node:test'
import { attestationMessage } from '../src/operations/attestation.ts'
import { identityAttestationValue, identityCollections, wrapIdentityWrites } from '../src/operations/identityAttestation.ts'

const original = { id: process.env.ILLAPA_ATTESTATION_KEY_ID, key: process.env.ILLAPA_ATTESTATION_KEY }
after(() => {
  for (const [name, value] of [['ILLAPA_ATTESTATION_KEY_ID', original.id], ['ILLAPA_ATTESTATION_KEY', original.key]]) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value
  }
})
const secret = 'ab'.repeat(32)
const withKey = () => { process.env.ILLAPA_ATTESTATION_KEY_ID = 'unit-1'; process.env.ILLAPA_ATTESTATION_KEY = secret }
const withoutKey = () => { delete process.env.ILLAPA_ATTESTATION_KEY_ID; delete process.env.ILLAPA_ATTESTATION_KEY }

/** Records what each transaction executed; drizzle's sql chunks are flattened to text. */
function fakeAdapter() {
  const log = []
  const text = query => (query.queryChunks ?? []).map(chunk => typeof chunk === 'object' && chunk && 'value' in chunk ? [chunk.value].flat().join('') : '?').join('')
  const transaction = name => ({ name, execute: async query => {
    const statement = text(query)
    log.push([name, statement])
    if (statement.includes('to_regprocedure')) return { rows: [{ ready: true }] }
    if (statement.includes('illapa_attestation_context')) return { rows: [{ instance: 'nonce', tx: '42' }] }
    return { rows: [] }
  } })
  let next = 0
  const adapter = {
    sessions: { request: { db: transaction('request') } },
    async beginTransaction() { const id = `own${next++}`; this.sessions[id] = { db: transaction(id) }; log.push([id, 'BEGIN']); return id },
    async commitTransaction(id) { log.push([id, 'COMMIT']); delete this.sessions[id] },
    async rollbackTransaction(id) { log.push([id, 'ROLLBACK']); delete this.sessions[id] },
  }
  for (const name of ['create', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'upsert']) {
    adapter[name] = async args => { if (args.fail) throw new Error('write failed'); log.push([String(await args.req?.transactionID ?? 'autocommit'), `${name} ${args.collection}`]); return args.req }
  }
  return { adapter: wrapIdentityWrites(adapter), log }
}

test('the identity attestation is the HMAC of the shared encoding over identity, instance and transaction', () => {
  const key = { id: 'unit-1', secret: Buffer.from(secret, 'hex') }
  const expected = createHmac('sha256', key.secret).update(attestationMessage('identity', 'nonce', '42', [])).digest('hex')
  assert.equal(identityAttestationValue(key, 'nonce', '42'), `unit-1:${expected}`)
  assert.notEqual(identityAttestationValue(key, 'nonce', '43'), identityAttestationValue(key, 'nonce', '42'), 'bound to the transaction')
  assert.notEqual(identityAttestationValue(key, 'other', '42'), identityAttestationValue(key, 'nonce', '42'), 'bound to the database generation')
  assert.deepEqual([...identityCollections].sort(), ['authorization-roles', 'editorial-policies', 'global-grants', 'policy-delegations', 'site-memberships', 'users'])
})

test('writes of other collections pass through untouched', async () => {
  withKey()
  const { adapter, log } = fakeAdapter()
  await adapter.updateOne({ collection: 'destinations' })
  assert.deepEqual(log, [['autocommit', 'updateOne destinations']])
  withoutKey()
  await adapter.create({ collection: 'media' })
})

test('an identity write inside the request transaction is attested there, once per transaction', async () => {
  withKey()
  const { adapter, log } = fakeAdapter()
  await adapter.updateOne({ collection: 'users', req: { transactionID: Promise.resolve('request') } })
  await adapter.create({ collection: 'site-memberships', req: { transactionID: 'request' } })
  const statements = log.map(([where, statement]) => `${where}: ${statement.includes('set_config') ? 'attest' : statement.split(' ')[0]}`)
  assert.deepEqual(statements.filter(line => !line.includes('SELECT')), ['request: attest', 'request: updateOne', 'request: create'])
})

test('an identity write without a transaction gets its own attested transaction and commits it', async () => {
  withKey()
  const { adapter, log } = fakeAdapter()
  const req = { transactionID: undefined, locale: 'es' }
  const seen = await adapter.updateOne({ collection: 'users', req })
  assert.equal(seen.transactionID, 'own0', 'the write runs in the new transaction')
  assert.equal(seen.locale, 'es', 'other request properties are the caller\'s')
  assert.equal(req.transactionID, undefined, 'the caller\'s request is not modified')
  assert.deepEqual(log.filter(([, statement]) => !statement.startsWith('SELECT to_reg') && !statement.includes('illapa_attestation_context'))
    .map(([where, statement]) => `${where}: ${statement.includes('set_config') ? 'attest' : statement}`), ['own0: BEGIN', 'own0: attest', 'own0: updateOne users', 'own0: COMMIT'])
  await assert.rejects(adapter.deleteOne({ collection: 'users', fail: true }), /write failed/)
  assert.deepEqual(log.at(-1), ['own1', 'ROLLBACK'])
})

test('without the key every identity write fails closed with 503 and nothing is written', async () => {
  withoutKey()
  const { adapter, log } = fakeAdapter()
  for (const collection of identityCollections) {
    await assert.rejects(adapter.create({ collection, req: { transactionID: 'request' } }), error => error.status === 503)
    await assert.rejects(adapter.updateOne({ collection }), error => error.status === 503)
  }
  assert.ok(!log.some(([, statement]) => /^(create|updateOne) /.test(statement)), 'no write reached the adapter')
  assert.ok(log.filter(([, statement]) => statement === 'BEGIN').every(([id]) => log.some(entry => entry[0] === id && entry[1] === 'ROLLBACK')), 'own transactions are rolled back')
})
