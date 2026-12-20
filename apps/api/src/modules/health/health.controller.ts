import { Controller, Get, Inject, Req, Res } from '@nestjs/common'
import { bearerMatches } from '@platform/kernel/secret'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, TELEMETRY } from '../../core/tokens.js'

@Controller()
export class HealthController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(TELEMETRY) private readonly telemetry: Telemetry,
  ) {}

  @Get('v1/health')
  check(): { status: 'ok'; service: 'api' } {
    return { status: 'ok', service: 'api' }
  }

  /**
   * Métricas en formato Prometheus, solo para quien presenta `METRICS_TOKEN`. Sin esa variable
   * la ruta responde como si no existiera.
   */
  @Get('metrics')
  metrics(@Req() request: FastifyRequest, @Res() reply: FastifyReply): void {
    const token = this.config.telemetry.metricsToken
    if (!token) throw new ApiFault('not_found', 404)
    if (!bearerMatches(String(request.headers.authorization ?? ''), token, 32)) throw new ApiFault('forbidden', 403)
    reply.hijack()
    this.telemetry.prometheus.getMetricsRequestHandler(request.raw, reply.raw)
  }
}
