import { timingSafeEqual } from 'node:crypto'
import { Body, Controller, Delete, Get, HttpCode, HttpException, Inject, Param, Post, Query, Req } from '@nestjs/common'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { InquiryConfig } from './config.js'
import { validateInquiry } from './contract.js'
import { IdempotencyConflict, InquiryStore } from './store.js'

export const INQUIRY_CONFIG = Symbol('inquiry config')
export const INQUIRY_STORE = Symbol('inquiry store')

export class InquiryFault extends HttpException {
  constructor(
    readonly code: string,
    status: number,
  ) {
    super({ code }, status)
  }
}

@Controller('v1/inquiries')
export class InquiryController {
  constructor(
    @Inject(INQUIRY_CONFIG) private readonly config: InquiryConfig,
    @Inject(INQUIRY_STORE) private readonly store: InquiryStore | null,
  ) {}

  @Post()
  @HttpCode(202)
  async capture(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.config.enabled || !this.store) throw new InquiryFault('capture_disabled', 503)
    if (!validateInquiry(body)) throw new InquiryFault('invalid_request', 400)
    if (!this.config.sites.includes(body.siteId)) throw new InquiryFault('site_denied', 403)
    if (body.website !== '') throw new InquiryFault('invalid_request', 400)
    const key = request.headers['idempotency-key']
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(key)) throw new InquiryFault('invalid_request', 400)
    try {
      const id = await this.store.capture(body, key)
      return { version: '1', id, status: 'pending_delivery' }
    } catch (error) {
      if (error instanceof IdempotencyConflict) throw new InquiryFault('idempotency_conflict', 409)
      throw new InquiryFault('temporarily_unavailable', 503)
    }
  }

  /** El panel de administración se identifica con el token que comparte con el CMS. */
  private requireAdmin(request: FastifyRequest): InquiryStore {
    const token = this.config.adminToken,
      given = /^Bearer (.+)$/.exec(String(request.headers.authorization ?? ''))?.[1] ?? ''
    const expected = Buffer.from(token ?? ''),
      received = Buffer.from(given)
    if (!token || expected.length !== received.length || !timingSafeEqual(expected, received))
      throw new InquiryFault('forbidden', 403)
    if (!this.store) throw new InquiryFault('capture_disabled', 503)
    return this.store
  }

  /** Borrado desde el panel: consultas ya atendidas o de prueba. */
  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() request: FastifyRequest, @Param('id') id: string) {
    const store = this.requireAdmin(request)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
      throw new InquiryFault('invalid_request', 400)
    let removed: boolean
    try {
      removed = await store.remove(id)
    } catch {
      throw new InquiryFault('temporarily_unavailable', 503)
    }
    if (!removed) throw new InquiryFault('not_found', 404)
  }

  /** Lectura para el panel de administración. */
  @Get()
  async list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    const store = this.requireAdmin(request)
    if (siteId !== undefined && !/^[a-z][a-z0-9-]{1,39}$/.test(siteId)) throw new InquiryFault('invalid_request', 400)
    const size = Math.min(200, Math.max(1, Number(limit) || 50))
    try {
      return { version: '1', items: await store.list(siteId, size) }
    } catch {
      throw new InquiryFault('temporarily_unavailable', 503)
    }
  }
}

/** Per-process fixed windows; no unbounded map and no raw IP retention. */
export class InstanceLimiter {
  private readonly buckets = new Map<string, { count: number; until: number }>()
  constructor(
    private readonly limit: number,
    private readonly capacity = 10000,
  ) {}
  allow(key: string, now = Date.now()): boolean {
    for (const [id, bucket] of this.buckets) if (bucket.until <= now) this.buckets.delete(id)
    let bucket = this.buckets.get(key)
    if (!bucket) {
      if (this.buckets.size >= this.capacity) return false
      bucket = { count: 0, until: now + 60000 }
      this.buckets.set(key, bucket)
    }
    return ++bucket.count <= this.limit
  }
}

export function installInquiryHooks(server: FastifyInstance, config: InquiryConfig, store: InquiryStore | null) {
  const limiter = new InstanceLimiter(config.rateLimit)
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
