import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { gunzip } from 'node:zlib'
import { Controller, Get, Inject, Param, Req, Res } from '@nestjs/common'
import { newNonce } from '@platform/kernel/csp'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { API_CONFIG } from '../../core/tokens.js'
import { documents } from './docs.contract.js'
import { page, policy } from './docs.page.js'

/** Documentación para desarrolladores: la especificación y una página donde leerla y probarla. */
@Controller('docs')
export class DocsController {
  private readonly documents
  private viewer?: Promise<{ gzip: Buffer; version: string }>

  constructor(@Inject(API_CONFIG) config: Pick<ApiConfig, 'docs'>) {
    this.documents = documents(config.docs)
  }

  @Get()
  async home(@Res() reply: FastifyReply) {
    const nonce = newNonce()
    const { version } = await this.script()
    const listed = [...this.documents].map(([name, { title }]) => ({ name, title }))
    return reply
      .header('Content-Type', 'text/html; charset=utf-8')
      .header('Content-Security-Policy', policy(nonce))
      .header('Referrer-Policy', 'no-referrer')
      .send(page(nonce, `/docs/viewer.js?v=${version}`, listed))
  }

  /** El visor, que no cambia hasta la siguiente versión: su dirección lleva la huella del archivo. */
  @Get('viewer.js')
  async code(@Req() request: FastifyRequest, @Res() reply: FastifyReply) {
    const { gzip } = await this.script()
    void reply
      .header('Content-Type', 'text/javascript; charset=utf-8')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .header('Vary', 'Accept-Encoding')
    if (!/\bgzip\b/.test(String(request.headers['accept-encoding'] ?? '')))
      return reply.send(await promisify(gunzip)(gzip))
    return reply.header('Content-Encoding', 'gzip').send(gzip)
  }

  /** La especificación OpenAPI, para importarla en Postman, Insomnia o un generador de clientes. */
  @Get(':file')
  document(@Param('file') file: string) {
    const found = file.endsWith('.json') ? this.documents.get(file.slice(0, -'.json'.length)) : undefined
    if (!found) throw new ApiFault('not_found', 404)
    return found.body
  }

  private script() {
    this.viewer ??= readFile(new URL('./viewer.js.gz', import.meta.url)).then(gzip => ({
      gzip,
      version: createHash('sha256').update(gzip).digest('hex').slice(0, 12),
    }))
    return this.viewer
  }
}
