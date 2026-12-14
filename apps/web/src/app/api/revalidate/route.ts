import { timingSafeEqual } from 'node:crypto'
import { revalidateTag } from 'next/cache'
import { cmsCacheTag } from '../../../lib/cms'

/**
 * El CMS llama aquí cuando se publica o cambia algo: la web descarta lo que tenía en caché
 * y la siguiente visita ya ve el contenido nuevo. Exige el secreto que comparten.
 */
export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET ?? ''
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
  const expected = Buffer.from(secret),
    received = Buffer.from(given)
  if (secret.length < 32 || expected.length !== received.length || !timingSafeEqual(expected, received))
    return new Response(null, { status: 404 })
  revalidateTag(cmsCacheTag, { expire: 0 })
  return new Response(null, { status: 204 })
}
