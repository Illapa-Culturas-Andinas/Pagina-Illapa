import { getPayload } from 'payload'
import config from '../src/payload.config'
import { provisionAdministrator } from '../src/operations/provisionAdministrator'

const email = process.env.ILLAPA_ADMIN_EMAIL || ''
const password = process.env.ILLAPA_ADMIN_PASSWORD || ''
delete process.env.ILLAPA_ADMIN_PASSWORD
const payload = await getPayload({ config })
try {
  await provisionAdministrator(payload, email, password)
  console.log('Initial administrator provisioned. Remove the provisioning credentials from the environment.')
} finally {
  await payload.destroy()
}
