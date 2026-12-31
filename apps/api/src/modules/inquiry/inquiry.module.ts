import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { ApiConfig } from '../../core/config.js'
import type { Hasher } from '../../core/hasher.js'
import { hourMs, recurring } from '../../core/job.js'
import type { Telemetry } from '../../core/telemetry.js'
import { API_CONFIG, DATABASE, HASHER, TELEMETRY } from '../../core/tokens.js'
import { InquiryController } from './inquiry.controller.js'
import { InquiryDeliveryJob } from './inquiry.job.js'
import { InquiryRepository } from './inquiry.repository.js'
import { INQUIRY_REPOSITORY, InquiryService } from './inquiry.service.js'

@Module({
  controllers: [InquiryController],
  providers: [
    {
      provide: INQUIRY_REPOSITORY,
      useFactory: (pool: Pool | null, hasher: Hasher | null) =>
        pool && hasher ? new InquiryRepository(pool, hasher) : null,
      inject: [DATABASE, HASHER],
    },
    InquiryService,
    InquiryDeliveryJob,
    {
      // Las consultas ya entregadas se borran pasado el plazo de conservación, si hay uno.
      provide: Symbol('inquiry retention'),
      useFactory: (repository: InquiryRepository | null, { retentionDays }: ApiConfig, telemetry: Telemetry) =>
        recurring(
          hourMs,
          repository && retentionDays ? () => repository.purge(retentionDays) : null,
          telemetry.jobFailed('inquiry-retention'),
        ),
      inject: [INQUIRY_REPOSITORY, API_CONFIG, TELEMETRY],
    },
  ],
  exports: [InquiryService],
})
export class InquiryModule {}
