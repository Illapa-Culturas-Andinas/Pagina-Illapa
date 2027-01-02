import { Controller, Get, Inject, Query, Req } from '@nestjs/common'
import type { SharedLimiter } from '@platform/kernel/rate-limit'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import type { Limits } from '../../core/limits.js'
import { assertPanel } from '../../core/panel.policy.js'
import { API_CONFIG, LIMITS } from '../../core/tokens.js'
import { validateOverview, validateSpeed } from './seo.contract.js'
import { belongs, grantOf } from './seo.policy.js'
import { SeoService } from './seo.service.js'

/** Mediciones de velocidad por persona y hora: cada una ocupa medio minuto de PageSpeed. */
const speedChecks = 40

/** Resultados en buscadores de un sitio: para cualquier cuenta del panel que trabaje en él. */
@Controller('v1/seo')
export class SeoController {
  private readonly checks: SharedLimiter

  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(SeoService) private readonly seo: SeoService,
    @Inject(LIMITS) limits: Limits,
  ) {
    this.checks = limits.limiter({ limit: speedChecks, windowMs: 60 * 60_000 })
  }

  @Get('overview')
  async overview(@Req() request: FastifyRequest, @Query() query: Record<string, unknown>) {
    const grant = grantOf(assertPanel(request, this.config))
    const asked = { ...query }
    if (!validateOverview(asked)) throw new ApiFault('invalid_request', 400)
    return this.seo.overview(grant, asked.days)
  }

  @Get('speed')
  async speed(@Req() request: FastifyRequest, @Query() query: Record<string, unknown>) {
    const claims = assertPanel(request, this.config)
    const grant = grantOf(claims)
    const asked = { ...query }
    if (!validateSpeed(asked)) throw new ApiFault('invalid_request', 400)
    if (![grant.url, grant.measured].some(site => belongs(asked.url, site))) throw new ApiFault('invalid_request', 400)
    if (!(await this.checks.allow(`seo-speed:${claims.sub}`))) throw new ApiFault('rate_limited', 429)
    return this.seo.speed(asked)
  }
}
