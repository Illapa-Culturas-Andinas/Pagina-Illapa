import { getPayload } from 'payload'
import config from './editorial.config'
import { installFixture } from './fixture-schema'

const payload = await getPayload({ config })
try {
  // This CLI runs as the schema owner. Newly installed fixture tables must
  // receive the same grants as migrated production tables before app tests.
  await installFixture(payload)
  await payload.db.pool.query('SELECT illapa_apply_privileges()')
} finally { await payload.destroy() }
