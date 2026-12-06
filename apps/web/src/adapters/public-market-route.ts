
import { PublicV2Client, PublicV2HttpError } from '../../../../packages/contracts/public-v2.client.ts'
import { getCmsOrigin } from './public-page-v2.ts'

function publicClient() {
  const origin = getCmsOrigin()
  if (!origin) throw new Error('El contenido publicado no está disponible')
  return new PublicV2Client(origin)
}

export async function readMarketRoute(siteId: string, pathname: string) {
  try {
    return await publicClient().getRoute({ siteId, path: pathname })
  } catch (error) {
    if (error instanceof PublicV2HttpError && error.status === 404 && error.body?.error.code === 'NOT_FOUND') return null
    throw new Error('El contenido publicado no está disponible')
  }
}

export async function readMarketListing(siteId: string, category: string, cursor?: string) {
  try {
    return await publicClient().getListing({ siteId, category, cursor })
  } catch (error) {
    // The category may be withdrawn between the two independent snapshots.
    if (error instanceof PublicV2HttpError && error.status === 404 && error.body?.error.code === 'NOT_FOUND') return null
    if (cursor && error instanceof PublicV2HttpError && error.status === 400 && error.body?.error.code === 'INVALID_REQUEST') return null
    throw new Error('El listado publicado no está disponible')
  }
}
