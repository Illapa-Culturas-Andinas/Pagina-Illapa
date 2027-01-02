import { Module, type DynamicModule } from '@nestjs/common'
import type { ApiConfig } from './core/config.js'
import { CoreModule } from './core/core.module.js'
import { AssistantModule } from './modules/assistant/assistant.module.js'
import { ClaimModule } from './modules/claim/claim.module.js'
import { ContentModule } from './modules/content/content.module.js'
import { DocsModule } from './modules/docs/docs.module.js'
import { HealthModule } from './modules/health/health.module.js'
import { InquiryModule } from './modules/inquiry/inquiry.module.js'
import { KeysModule } from './modules/keys/keys.module.js'
import { LeadsModule } from './modules/leads/leads.module.js'
import { OtmModule } from './modules/otm/otm.module.js'
import { ReviewsModule } from './modules/reviews/reviews.module.js'
import { SeoModule } from './modules/seo/seo.module.js'
import { WebhooksModule } from './modules/webhooks/webhooks.module.js'

@Module({})
export class AppModule {
  static with(config: ApiConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        CoreModule.with(config),
        HealthModule,
        InquiryModule,
        ClaimModule,
        WebhooksModule,
        AssistantModule,
        ReviewsModule,
        KeysModule,
        ContentModule,
        LeadsModule,
        OtmModule,
        SeoModule,
        DocsModule,
      ],
    }
  }
}
