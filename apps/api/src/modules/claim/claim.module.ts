import { Module } from '@nestjs/common'
import type { Pool } from 'pg'
import type { Hasher } from '../../core/hasher.js'
import { DATABASE, HASHER } from '../../core/tokens.js'
import { ClaimController } from './claim.controller.js'
import { ClaimMailJob } from './claim.job.js'
import { ClaimRepository } from './claim.repository.js'
import { CLAIM_REPOSITORY, ClaimService } from './claim.service.js'

@Module({
  controllers: [ClaimController],
  providers: [
    {
      provide: CLAIM_REPOSITORY,
      useFactory: (pool: Pool | null, hasher: Hasher | null) =>
        pool && hasher ? new ClaimRepository(pool, hasher) : null,
      inject: [DATABASE, HASHER],
    },
    ClaimService,
    ClaimMailJob,
  ],
})
export class ClaimModule {}
