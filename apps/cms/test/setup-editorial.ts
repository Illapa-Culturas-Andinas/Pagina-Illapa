import { getPayload } from 'payload'
import config from './editorial.config'
import { installFixture } from './fixture-schema'

const payload = await getPayload({ config })
try { await installFixture(payload) } finally { await payload.destroy() }
