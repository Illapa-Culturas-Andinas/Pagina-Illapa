import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { Hasher } from '../../core/hasher.js'
import { DATABASE, HASHER } from '../../core/tokens.js'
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
  ],
})
export class InquiryModule {}
