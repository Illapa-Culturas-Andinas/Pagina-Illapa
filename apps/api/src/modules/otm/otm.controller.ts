import { Controller, Get, Inject, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { assertPanel } from '../../core/panel.policy.js'
import { API_CONFIG } from '../../core/tokens.js'
import { validateQuery } from './otm.contract.js'
import { OtmService } from './otm.service.js'

/** Itinerarios del OTM: para cualquier cuenta del panel, solo lectura. */
@Controller('v1/otm')
export class OtmController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(OtmService) private readonly otm: OtmService,
  ) {}

  @Get('itineraries')
  async itineraries(@Req() request: FastifyRequest, @Query() query: Record<string, unknown>) {
    assertPanel(request, this.config)
    const asked = { ...query }
    if (!validateQuery(asked)) throw new ApiFault('invalid_request', 400)
    return this.otm.itineraries(asked)
  }
}
