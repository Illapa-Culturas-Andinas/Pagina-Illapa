import { timingSafeEqual } from 'node:crypto'
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import type { InquiryConfig } from '../inquiry/config.js'
import { INQUIRY_CONFIG, InquiryFault } from '../inquiry/http.js'
import { IdempotencyConflict } from '../inquiry/store.js'
import { validateAnswer, validateClaim } from './contract.js'
import type { ClaimStore } from './store.js'

export const CLAIM_STORE = Symbol('claim store')
/** Si el servicio puede enviar correo: la web avisa al consumidor de si recibirá la copia. */
export const CLAIM_MAIL = Symbol('claim mail')

/**
 * Libro de reclamaciones. El registro es público y pasa los mismos controles que las consultas
 * (origen, límite por instancia, sitio permitido, clave de idempotencia); la lectura y la
 * respuesta son del panel de administración. No hay borrado: el libro se conserva.
 */
@Controller('v1/claims')
export class ClaimController {
  constructor(
    @Inject(INQUIRY_CONFIG) private readonly config: InquiryConfig,
    @Inject(CLAIM_STORE) private readonly store: ClaimStore | null,
    @Inject(CLAIM_MAIL) private readonly mailed: boolean,
  ) {}

  @Post()
  @HttpCode(201)
  async register(@Body() body: unknown, @Req() request: FastifyRequest) {
    if (!this.config.enabled || !this.store) throw new InquiryFault('capture_disabled', 503)
    if (!validateClaim(body)) throw new InquiryFault('invalid_request', 400)
    if (!this.config.sites.includes(body.siteId)) throw new InquiryFault('site_denied', 403)
    if (body.website !== '') throw new InquiryFault('invalid_request', 400)
    const key = request.headers['idempotency-key']
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{16,128}$/.test(key)) throw new InquiryFault('invalid_request', 400)
    try {
      return { version: '1', ...(await this.store.capture(body, key)), mailed: this.mailed }
    } catch (error) {
      if (error instanceof IdempotencyConflict) throw new InquiryFault('idempotency_conflict', 409)
      throw new InquiryFault('temporarily_unavailable', 503)
    }
  }

  /** El panel de administración se identifica con el token que comparte con el CMS. */
  private requireAdmin(request: FastifyRequest): ClaimStore {
    const expected = Buffer.from(this.config.adminToken ?? ''),
      received = Buffer.from(/^Bearer (.+)$/.exec(String(request.headers.authorization ?? ''))?.[1] ?? '')
    if (!expected.length || expected.length !== received.length || !timingSafeEqual(expected, received))
      throw new InquiryFault('forbidden', 403)
    if (!this.store) throw new InquiryFault('capture_disabled', 503)
    return this.store
  }

  @Get()
  async list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    const store = this.requireAdmin(request)
    if (siteId !== undefined && !/^[a-z][a-z0-9-]{1,39}$/.test(siteId)) throw new InquiryFault('invalid_request', 400)
    try {
      return { version: '1', items: await store.list(siteId, Math.min(200, Math.max(1, Number(limit) || 100))) }
    } catch {
      throw new InquiryFault('temporarily_unavailable', 503)
    }
  }

  /** Respuesta del proveedor: se registra una sola vez y se envía al consumidor. */
  @Put(':id/response')
  @HttpCode(204)
  async answer(@Req() request: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    const store = this.requireAdmin(request)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) || !validateAnswer(body))
      throw new InquiryFault('invalid_request', 400)
    let result: Awaited<ReturnType<ClaimStore['answer']>>
    try {
      result = await store.answer(id, body.text.trim())
    } catch {
      throw new InquiryFault('temporarily_unavailable', 503)
    }
    if (result === 'missing') throw new InquiryFault('not_found', 404)
    if (result === 'answered') throw new InquiryFault('already_answered', 409)
  }
}
