import assert from 'node:assert/strict'
import { buildConfig } from 'payload'
import { createCMSConfig } from '../src/payload.config'
import { editorialCollection } from '../src/editorial/collection'

// Fixture setup (run only in a scratch copy against a fresh test database):
// 1. With production config, run payload migrate:create sync_snapshot. Keep its
//    JSON snapshot only and restore migrations/index.ts to its tracked version.
//    The tracked snapshot predates the governed-image tables already migrated.
// 2. Select PAYLOAD_CONFIG_PATH=test/field-types.config.ts, then run
//    payload migrate:create field_samples, payload migrate, and finally
//    payload run test/field-types.integration.ts.
assert.equal(new URL(process.env.DATABASE_URL || '').pathname, '/illapa_editorial_test')
const config = createCMSConfig()
const fixture = editorialCollection({
  slug: 'field-samples',
  fields: [
    { name: 'title', type: 'text', required: true },
    { name: 'details', type: 'group', fields: [
      { name: 'checked', type: 'checkbox', required: true },
      { name: 'measurement', type: 'number', required: true, min: -5, max: 5, custom: { illapaDecimal: true } },
    ] },
  ],
})
export default buildConfig({ ...config, collections: [...(config.collections ?? []), fixture], typescript: { autoGenerate: false } })
