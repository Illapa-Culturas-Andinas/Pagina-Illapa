import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { ApiFault } from '../../shared/fault.js'
import { adminList, isUuid, publicSubmission, requireAdmin } from '../../shared/request.js'
import type { InquiryConfig } from '../inquiry/config.js'
import { INQUIRY_CONFIG } from '../inquiry/http.js'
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
    if (!this.config.enabled || !this.store) throw new ApiFault('capture_disabled', 503)
    if (!validateClaim(body)) throw new ApiFault('invalid_request', 400)
    const key = publicSubmission(request, body, this.config.sites)
    try {
      return { version: '1', ...(await this.store.capture(body, key)), mailed: this.mailed }
    } catch (error) {
      if (error instanceof IdempotencyConflict) throw new ApiFault('idempotency_conflict', 409)
      throw new ApiFault('temporarily_unavailable', 503)
    }
  }

  @Get()
  list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    return adminList(request, this.config.adminToken, this.store, { siteId, limit }, 100)
  }

  /** Respuesta del proveedor: se registra una sola vez y se envía al consumidor. */
  @Put(':id/response')
  @HttpCode(204)
  async answer(@Req() request: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    const store = requireAdmin(request, this.config.adminToken, this.store)
    if (!isUuid(id) || !validateAnswer(body)) throw new ApiFault('invalid_request', 400)
    let result: Awaited<ReturnType<ClaimStore['answer']>>
    try {
      result = await store.answer(id, body.text.trim())
    } catch {
      throw new ApiFault('temporarily_unavailable', 503)
    }
    if (result === 'missing') throw new ApiFault('not_found', 404)
    if (result === 'answered') throw new ApiFault('already_answered', 409)
  }
}
