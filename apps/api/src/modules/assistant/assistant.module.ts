import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from '../../core/config.js'
import { hourMs, recurring } from '../../core/job.js'
import type { Limits } from '../../core/limits.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, DATABASE, LIMITS, TELEMETRY } from '../../core/tokens.js'
import { AssistantClient } from './assistant.client.js'
import { AssistantController } from './assistant.controller.js'
import { AssistantAuditRepository } from './assistant.repository.js'
import { ASSISTANT_AUDIT, ASSISTANT_CLIENT, AssistantService } from './assistant.service.js'

@Module({
  controllers: [AssistantController],
  providers: [
    {
      provide: ASSISTANT_CLIENT,
      useFactory: (config: ApiConfig, { observe }: Telemetry) =>
        config.assistantUrl ? new AssistantClient(config.assistantUrl, fetch, observe) : null,
      inject: [API_CONFIG, TELEMETRY],
    },
    {
      provide: ASSISTANT_AUDIT,
      useFactory: (pool: Pool | null) => (pool ? new AssistantAuditRepository(pool) : null),
      inject: [DATABASE],
    },
    {
      provide: AssistantService,
      useFactory: (
        client: AssistantClient | null,
        audit: AssistantAuditRepository | null,
        config: ApiConfig,
        limits: Limits,
      ) =>
        new AssistantService(
          client,
          audit,
          limits.limiter({ limit: config.assistantMessageLimit, windowMs: hourMs }),
          limits.limiter({ limit: config.assistantSuggestionLimit, windowMs: hourMs }),
        ),
      inject: [ASSISTANT_CLIENT, ASSISTANT_AUDIT, API_CONFIG, LIMITS],
    },
    {
      // La constancia de uso se borra pasado el plazo de conservación, si hay uno.
      provide: Symbol('assistant retention'),
      useFactory: (audit: AssistantAuditRepository | null, { retentionDays }: ApiConfig, telemetry: Telemetry) =>
        recurring(
          hourMs,
          audit && retentionDays ? () => audit.purge(retentionDays) : null,
          telemetry.jobFailed('assistant-retention'),
        ),
      inject: [ASSISTANT_AUDIT, API_CONFIG, TELEMETRY],
    },
  ],
})
export class AssistantModule {}
