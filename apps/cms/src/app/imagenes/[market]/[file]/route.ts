import { publishedImage } from '../../../../shared/imageStore'

type Context = { params: Promise<{ market: string; file: string }> }

/**
 * Entrada a las imágenes publicadas por el dominio del CMS, para quien no puede llegar al servicio por el suyo
 * (infrastructure/cloudflare/imagenes.js). La dirección que ven los buscadores es siempre la otra.
 */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const { market, file } = await params
  return publishedImage(`/${market}/${file}`, request.signal)
}
