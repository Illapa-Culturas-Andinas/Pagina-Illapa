import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import { API_CONFIG } from '../../core/tokens.js'
import { WebhooksController } from './webhooks.controller.js'
import { WebhooksService } from './webhooks.service.js'

@Module({
  controllers: [WebhooksController],
  providers: [
    { provide: WebhooksService, useFactory: (config: ApiConfig) => new WebhooksService(config), inject: [API_CONFIG] },
  ],
})
export class WebhooksModule {}
