import { getPayload } from 'payload'
import config from '../src/payload.config'
import { legacyTermSlugCounts } from '../src/collections/taxonomy/adoption'

const payload = await getPayload({ config })
let pending = false
try {
  const counts = await legacyTermSlugCounts(payload.db.drizzle)
  pending = counts.some(row => row.disposition === 'investigate-integrity' || row.disposition === 'adopt')
  console.log(JSON.stringify({ taxonomySlugAdoption: counts, blocking: pending }))
  if (pending) {
    console.error('TAXONOMY_ADOPTION_REQUIRED: investigate integrity errors and adopt active-site terms through editorial edit, independent approval and publication.')
  }
  if (counts.some(row => row.disposition === 'defer-publication')) {
    console.error('Draft sites: prepare and independently review a corrected revision. Rerun preflight if separately activated.')
  }
  if (counts.some(row => row.disposition === 'retain-archived')) {
    console.error('Archived sites: retain historical terms read-only. Keep the site archived.')
  }
} finally {
  await payload.destroy()
}
// Payload's script runner resets process.exitCode after a module returns.
if (pending) process.exit(2)
