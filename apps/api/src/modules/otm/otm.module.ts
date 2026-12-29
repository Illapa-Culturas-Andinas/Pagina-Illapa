import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, TELEMETRY } from '../../core/tokens.js'
import { Upstream } from '../../core/upstream.js'
import { OtmClient } from './otm.client.js'
import { OtmController } from './otm.controller.js'
import { OTM_CLIENT, OtmService } from './otm.service.js'

@Module({
  controllers: [OtmController],
  providers: [
    {
      provide: OTM_CLIENT,
      useFactory: ({ otm }: ApiConfig, { observe }: Telemetry) =>
        otm ? new OtmClient(otm, new Upstream({ target: 'otm', observe, timeoutMs: 10_000, attempts: 2 })) : null,
      inject: [API_CONFIG, TELEMETRY],
    },
    { provide: OtmService, useFactory: (client: OtmClient | null) => new OtmService(client), inject: [OTM_CLIENT] },
  ],
})
export class OtmModule {}
