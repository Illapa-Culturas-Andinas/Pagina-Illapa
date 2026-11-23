import { getPayload } from 'payload'
import { reconcileMedia } from '../src/media/reconcile'
import config from '../src/payload.config'
import { reportCliFailure } from '../src/logging/safeLogger'

async function main() {
  const payload = await getPayload({ config })
  try {
    const apply = process.argv.includes('--apply')
    const eligible = await reconcileMedia(payload, apply)
    console.log({ apply, eligible })
  } finally { await payload.destroy() }
}

await main().catch(error => reportCliFailure('reconcile-media', error))
