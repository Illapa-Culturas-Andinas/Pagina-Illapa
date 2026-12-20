import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, TELEMETRY } from '../../core/tokens.js'
import { WebhooksController } from './webhooks.controller.js'
import { WebhooksService } from './webhooks.service.js'

@Module({
  controllers: [WebhooksController],
  providers: [
    {
      provide: WebhooksService,
      useFactory: (config: ApiConfig, { observe }: Telemetry) => new WebhooksService(config, { observe }),
      inject: [API_CONFIG, TELEMETRY],
    },
  ],
})
export class WebhooksModule {}
