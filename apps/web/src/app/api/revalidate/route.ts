import { bearerMatches } from '@platform/kernel/secret'
import { revalidateTag } from 'next/cache'
import { cmsCacheTag } from '../../../lib/cms'

/**
 * El CMS llama aquí cuando se publica o cambia algo: la web descarta lo que tenía en caché
 * y la siguiente visita ya ve el contenido nuevo. Exige el secreto que comparten.
 */
export async function POST(request: Request) {
  if (!bearerMatches(request.headers.get('authorization'), process.env.REVALIDATE_SECRET, 32))
    return new Response(null, { status: 404 })
  revalidateTag(cmsCacheTag, { expire: 0 })
  return new Response(null, { status: 204 })
}
