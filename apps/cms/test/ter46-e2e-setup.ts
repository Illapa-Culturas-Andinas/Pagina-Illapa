import assert from 'node:assert/strict'
import { getPayload } from 'payload'
import config from '../src/payload.config'

/** TER-46/47 E2E seed, after test/unified-e2e-setup.ts: a second global
 * administrator so template reviews have an independent approver. Synthetic
 * account; password from the environment, never printed. Idempotent. */
const password = process.env.ILLAPA_E2E_PASSWORD ?? ''
assert.ok(password.length >= 20, 'ILLAPA_E2E_PASSWORD (20+ characters) is required')
const prefix = process.env.ILLAPA_E2E_EMAIL_PREFIX ?? 'e2e'
const payload = await getPayload({ config })
try {
  const find = (email: string) => payload.find({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true, depth: 0, limit: 1 })
  const admin = (await find(`${prefix}-admin@example.test`)).docs[0]
  assert.ok(admin, 'run test/unified-e2e-setup.ts first')
  if (!(await find(`${prefix}-admin2@example.test`)).docs[0]) {
    await payload.create({ collection: 'users', user: { ...admin, collection: 'users' }, overrideAccess: false,
      data: { email: `${prefix}-admin2@example.test`, password, role: 'administrator' } })
  }
  console.log(`TER-46 seed: second administrator ${prefix}-admin2 available`)
} finally {
  await payload.destroy()
}
