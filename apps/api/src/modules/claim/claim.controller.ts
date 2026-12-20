import { Body, Controller, Get, HttpCode, Inject, Param, Post, Put, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { assertAdmin, listQuery, recordId } from '../../core/admin.policy.js'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { submissionKey } from '../../core/submission.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateAnswer, validateClaim } from './claim.contract.js'
import { ClaimService } from './claim.service.js'

export const claimPath = 'v1/claims'

/**
 * El registro es público y pasa los mismos controles que las consultas (origen, límite por
 * instancia, sitio permitido, clave de idempotencia); la lectura y la respuesta son del panel.
 */
@Controller(claimPath)
export class ClaimController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(ClaimService) private readonly claims: ClaimService,
  ) {}

  @Post()
  @HttpCode(201)
  async register(@Body() body: unknown, @Req() request: FastifyRequest) {
    this.claims.assertOpen()
    if (!validateClaim(body)) throw new ApiFault('invalid_request', 400)
    return this.claims.register(body, submissionKey(request, body, this.config.sites))
  }

  @Get()
  async list(@Req() request: FastifyRequest, @Query('siteId') siteId?: string, @Query('limit') limit?: string) {
    assertAdmin(request, this.config.adminToken)
    this.claims.assertOpen()
    const query = listQuery({ siteId, limit }, 100)
    return this.claims.list(query.siteId, query.limit)
  }

  /** Respuesta del proveedor: se registra una sola vez y se envía al consumidor. */
  @Put(':id/response')
  @HttpCode(204)
  async answer(@Req() request: FastifyRequest, @Param('id') id: string, @Body() body: unknown) {
    assertAdmin(request, this.config.adminToken)
    this.claims.assertOpen()
    recordId(id)
    if (!validateAnswer(body)) throw new ApiFault('invalid_request', 400)
    return this.claims.answer(id, body.text.trim())
  }
}
