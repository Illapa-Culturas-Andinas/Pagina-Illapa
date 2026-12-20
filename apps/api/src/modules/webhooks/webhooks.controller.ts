import { Body, Controller, HttpCode, Inject, Post, Req, type RawBodyRequest } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import type { ApiConfig } from '../../core/config.js'
import { ApiFault } from '../../core/fault.js'
import { API_CONFIG } from '../../core/tokens.js'
import { assertSigned } from '../../core/webhook.policy.js'
import { validateContentChanged } from './webhooks.contract.js'
import { WebhooksService } from './webhooks.service.js'

/** Avisos del CMS. Cada uno llega firmado; se responde al aceptarlo y el trabajo sigue aparte. */
@Controller('v1/webhooks')
export class WebhooksController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(WebhooksService) private readonly webhooks: WebhooksService,
  ) {}

  @Post('content')
  @HttpCode(202)
  async content(@Req() request: RawBodyRequest<FastifyRequest>, @Body() body: unknown) {
    assertSigned(request, this.config)
    if (!validateContentChanged(body)) throw new ApiFault('invalid_request', 400)
    void this.webhooks.contentChanged(body).catch(() => {})
    return { version: '1', accepted: true }
  }
}
