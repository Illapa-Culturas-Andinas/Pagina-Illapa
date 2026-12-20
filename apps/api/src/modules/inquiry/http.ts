import { FixedWindowLimiter } from '@platform/kernel/rate-limit'
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ApiFault } from '../../shared/fault.js'
import { adminList, isUuid, publicSubmission, requireAdmin } from '../../shared/request.js'
import type { InquiryConfig } from './config.js'
import { validateInquiry } from './contract.js'
import { IdempotencyConflict, InquiryStore } from './store.js'

export const INQUIRY_CONFIG = Symbol('inquiry config')
export const INQUIRY_STORE = Symbol('inquiry store')

@Controller('v1/inquiries')
export class InquiryController {
  constructor(
    @Inject(INQUIRY_CONFIG) private readonly config: InquiryConfig,
    @Inject(INQUIRY_STORE) private readonly store: InquiryStore | null,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.config.enabled || !this.store) throw new ApiFault('capture_disabled', 503)
    if (!validateInquiry(body)) throw new ApiFault('invalid_request', 400)
    const key = publicSubmission(request, body, this.config.sites)
    try {
      const id = await this.store.capture(body, key)
      return { version: '1', id, status: 'pending_delivery' }
    } catch (error) {
      if (error instanceof IdempotencyConflict) throw new ApiFault('idempotency_conflict', 409)
      throw new ApiFault('temporarily_unavailable', 503)
    }
  }

  /** Borrado desde el panel: consultas ya atendidas o de prueba. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() request: FastifyRequest, @Param('id') id: string) {
    const store = requireAdmin(request, this.config.adminToken, this.store)
    if (!isUuid(id)) throw new ApiFault('invalid_request', 400)
    let removed: boolean
    try {
      removed = await store.remove(id)
    } catch {
      throw new ApiFault('temporarily_unavailable', 503)
    }
    if (!removed) throw new ApiFault('not_found', 404)
  }

  /** Lectura para el panel de administración. */
  @Get()
  list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    return adminList(request, this.config.adminToken, this.store, { siteId, limit }, 50)
  }
}

export function installInquiryHooks(server: FastifyInstance, config: InquiryConfig, store: InquiryStore | null) {
  // Ventanas por proceso, con tope de claves y sin guardar la IP: la clave es su huella.
  const limiter = new FixedWindowLimiter({ limit: config.rateLimit })
  server.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff')
    // Los dos registros públicos pasan los mismos controles: consultas y libro de reclamaciones.
    if (!['/v1/inquiries', '/v1/claims'].includes(request.url.split('?')[0])) return
    // La lectura del panel no viene de un navegador: la protege su token, no el origen.
    if (request.method === 'GET') return
    const fail = (code: string, status: number) => reply.code(status).send({ code })
    if (!config.enabled || !store || !config.sites.length || !config.origins.length)
      return fail('capture_disabled', 503)
    const origin = request.headers.origin
    if (!origin || !config.origins.includes(origin)) return fail('origin_denied', 403)
    reply.header('Access-Control-Allow-Origin', origin).header('Vary', 'Origin')
    if (!limiter.allow(store.hash(request.ip))) {
      reply.header('Retry-After', '60')
      return fail('rate_limited', 429)
    }
    if (request.method === 'OPTIONS') {
      if (request.headers['access-control-request-method'] !== 'POST') return fail('invalid_request', 400)
      const headers = String(request.headers['access-control-request-headers'] ?? '')
        .toLowerCase()
        .split(',')
        .map(h => h.trim())
        .filter(Boolean)
      if (headers.some(h => !['content-type', 'idempotency-key'].includes(h))) return fail('invalid_request', 400)
      return reply
        .header('Access-Control-Allow-Methods', 'POST')
        .header('Access-Control-Allow-Headers', 'Content-Type, Idempotency-Key')
        .code(204)
        .send()
    }
  })
}
