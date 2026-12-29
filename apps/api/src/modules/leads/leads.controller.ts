import { Controller, Get, Inject, Query, Req } from '@nestjs/common'
import { bearerMatches } from '@platform/kernel/secret'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateQuery, type LeadsPage } from './leads.contract.js'
import { LeadsService } from './leads.service.js'

@Controller('v1/leads')
export class LeadsController {
  constructor(
    @Inject(API_CONFIG) private readonly config: Pick<ApiConfig, 'crmKey'>,
    @Inject(LeadsService) private readonly leads: LeadsService,
  ) {}

  /** La llama el servidor del CRM con su clave; nunca un navegador, así que no responde a CORS. */
  @Get()
  async list(@Req() request: FastifyRequest, @Query() query: unknown): Promise<LeadsPage> {
    if (!this.config.crmKey) throw new ApiFault('leads_off', 503)
    if (!bearerMatches(request.headers.authorization, this.config.crmKey, 32)) throw new ApiFault('forbidden', 403)
    const asked = { ...(query as object) }
    if (!validateQuery(asked)) throw new ApiFault('invalid_request', 400)
    return this.leads.page(asked)
  }
}
