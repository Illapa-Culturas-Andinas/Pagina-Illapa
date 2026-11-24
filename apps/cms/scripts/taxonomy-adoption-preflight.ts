import { getPayload } from 'payload'
import config from '../src/payload.config'
import { legacyTermSlugCounts } from '../src/collections/taxonomy/adoption'

const payload = await getPayload({ config })
let pending = false
try {
  const counts = await legacyTermSlugCounts(payload.db.drizzle)
  console.log(JSON.stringify({ taxonomySlugAdoption: counts }))
  pending = counts.some(row => row.missingSlugCount > 0)
  if (pending) {
    console.error('TAXONOMY_ADOPTION_REQUIRED: published terms without slugs require an authorized editorial edit, independent approval and publication.')
  }
} finally {
  await payload.destroy()
}
// Payload's script runner resets process.exitCode after a module returns.
if (pending) process.exit(2)
