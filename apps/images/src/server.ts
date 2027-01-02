import { bearerToken } from '@platform/kernel/secret'
import { focusOf, imagesAudience, isImageId, readImagePath, removalOf, type StoredImage } from '@platform/kernel/images'
import { verifyBody, verifyToken } from '@platform/kernel/token'
import Fastify, { LogController, type FastifyInstance, type FastifyRequest } from 'fastify'
import { maxUploadBytes, type ImagesConfig } from './config.js'
import { Pipeline, UnsupportedImage } from './pipeline.js'
import { Storage } from './storage.js'

/**
 * El servicio de imágenes. Dos puertas:
 * - El CMS, por la red interna, sube (`POST /v1/images`) y borra (`DELETE /v1/images/:id`), con cada orden firmada.
 * - Cualquiera lee una versión publicada en su dirección (`/es/camino-inca-<id>-1920.webp`).
 */
export async function createServer(config: ImagesConfig): Promise<FastifyInstance> {
  const server = Fastify({
    bodyLimit: maxUploadBytes,
    // El nombre de una imagen llega a 200 caracteres y Fastify, por defecto, corta en 100.
    routerOptions: { maxParamLength: 300 },
    // Solo sucesos: una línea por cada imagen servida taparía el resto.
    logController: new LogController({ disableRequestLogging: true }),
    logger: config.logLevel ? { level: config.logLevel, base: { service: 'platform-images' } } : false,
  })
  const storage = new Storage(config.directory)
  const pipeline = new Pipeline(config, error =>
    server.log.warn({ reason: error instanceof Error ? error.message : 'unknown' }, 'iLoveIMG failed: resized locally'),
  )
  await storage.prepare()
  server.addHook('onClose', () => pipeline.close())

  const token = (request: FastifyRequest) => bearerToken(request.headers.authorization)
  const signed = (request: FastifyRequest, content: string | Buffer) =>
    verifyBody(token(request), content, config.secret, imagesAudience)

  // Antes de leer el cuerpo: sin un token del CMS no se recibe ni un byte del archivo.
  server.addHook('onRequest', async (request, reply) => {
    if (request.url.startsWith('/v1/') && !verifyToken(token(request), config.secret, imagesAudience))
      return reply.code(403).send({ error: 'forbidden' })
  })

  server.addHook('onSend', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    if (!reply.hasHeader('Cache-Control')) reply.header('Cache-Control', 'no-store')
  })

  server.get('/health', async () => ({ status: 'ok' }))

  server.removeAllContentTypeParsers()
  server.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_request, body, done) =>
    done(null, body),
  )

  // `x` e `y`: el punto de interés, en porcentaje. Sin ellos, los recortes salen del centro.
  server.post<{ Querystring: { x?: string; y?: string } }>('/v1/images', async (request, reply) => {
    const file = request.body
    if (!Buffer.isBuffer(file)) return reply.code(415).send({ error: 'unsupported_type' })
    if (!signed(request, file)) return reply.code(403).send({ error: 'forbidden' })
    try {
      const { variants, resizer } = await pipeline.process(
        file,
        focusOf(Number(request.query.x ?? 50), Number(request.query.y ?? 50)),
      )
      const id = await storage.save(variants)
      request.log.info(
        { id, resizer, from: file.length, to: variants.filter(({ frame }) => !frame).at(-1)!.bytes },
        'image stored',
      )
      return reply.code(201).send({
        id,
        variants: variants.map(({ frame, width, height, bytes }) => ({ frame, width, height, bytes })),
      } satisfies StoredImage)
    } catch (error) {
      if (error instanceof UnsupportedImage) return reply.code(422).send({ error: 'unsupported_image' })
      throw error
    }
  })

  server.delete<{ Params: { id: string } }>('/v1/images/:id', async (request, reply) => {
    const { id } = request.params
    if (!isImageId(id) || !signed(request, removalOf(id))) return reply.code(403).send({ error: 'forbidden' })
    await storage.remove(id)
    return reply.code(204).send()
  })

  server.get('/:market/:file', async (request, reply) => {
    const wanted = readImagePath(request.url.split('?')[0])
    const file = wanted && (await storage.open(wanted))
    if (!file) return reply.code(404).send({ error: 'not_found' })
    const { size } = await file.stat()
    // Una dirección no cambia nunca de contenido: otra imagen es otro identificador.
    reply
      .header('Content-Type', 'image/webp')
      .header('Content-Length', size)
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('Content-Security-Policy', "default-src 'none'")
      .header('Cross-Origin-Resource-Policy', 'cross-origin')
    return reply.send(file.createReadStream())
  })

  return server
}
