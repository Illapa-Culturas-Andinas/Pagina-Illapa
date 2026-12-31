import { Module } from '@nestjs/common'
import type { ApiConfig } from '../../core/config.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, TELEMETRY } from '../../core/tokens.js'
import { Upstream } from '../../core/upstream.js'
import { ContentClient } from './content.client.js'
import { ContentController } from './content.controller.js'
import { ContentService } from './content.service.js'

@Module({
  controllers: [ContentController],
  providers: [
    {
      provide: ContentService,
      useFactory: ({ content }: ApiConfig, { observe }: Telemetry) =>
        new ContentService(
          content ? new ContentClient(content, new Upstream({ target: 'cms', observe, timeoutMs: 8000 })) : null,
          content?.publicUrl ?? '',
        ),
      inject: [API_CONFIG, TELEMETRY],
    },
  ],
})
export class ContentModule {}
