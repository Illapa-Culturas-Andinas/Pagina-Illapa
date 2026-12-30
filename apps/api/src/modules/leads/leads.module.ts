import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import { DATABASE } from '../../core/tokens.js'
import { InquiryModule } from '../inquiry/inquiry.module.js'
import { LeadsController } from './leads.controller.js'
import { LeadsRepository } from './leads.repository.js'
import { LEADS_REPOSITORY, LeadsService } from './leads.service.js'

@Module({
  imports: [InquiryModule],
  controllers: [LeadsController],
  providers: [
    {
      provide: LEADS_REPOSITORY,
      useFactory: (pool: Pool | null) => (pool ? new LeadsRepository(pool) : null),
      inject: [DATABASE],
    },
    LeadsService,
  ],
})
export class LeadsModule {}
