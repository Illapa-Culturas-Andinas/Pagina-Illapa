import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from '../../core/config.js'
import { API_CONFIG, DATABASE } from '../../core/tokens.js'
import { AssistantClient } from './assistant.client.js'
import { AssistantController } from './assistant.controller.js'
import { AssistantAuditRepository } from './assistant.repository.js'
import { ASSISTANT_AUDIT, ASSISTANT_CLIENT, AssistantService } from './assistant.service.js'

@Module({
  controllers: [AssistantController],
  providers: [
    {
      provide: ASSISTANT_CLIENT,
      useFactory: (config: ApiConfig) => (config.assistantUrl ? new AssistantClient(config.assistantUrl) : null),
      inject: [API_CONFIG],
    },
    {
      provide: ASSISTANT_AUDIT,
      useFactory: (pool: Pool | null) => (pool ? new AssistantAuditRepository(pool) : null),
      inject: [DATABASE],
    },
    {
      provide: AssistantService,
      useFactory: (client: AssistantClient | null, audit: AssistantAuditRepository | null) =>
        new AssistantService(client, audit),
      inject: [ASSISTANT_CLIENT, ASSISTANT_AUDIT],
    },
  ],
})
export class AssistantModule {}
