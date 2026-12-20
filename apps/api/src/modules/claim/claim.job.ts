import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import { every } from '../../core/job.js'
import type { MailConfig } from '../../core/mail.client.js'
import type { Telemetry } from '../../core/telemetry.js'
import { MAIL, TELEMETRY } from '../../core/tokens.js'
import { claimMailer, readProvider } from './claim.mail.js'
import { ClaimRepository } from './claim.repository.js'
import { CLAIM_REPOSITORY } from './claim.service.js'

/** Envía por correo la copia de cada hoja y su respuesta, y reintenta lo que falle. */
@Injectable()
export class ClaimMailJob implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void

  constructor(
    @Inject(CLAIM_REPOSITORY) private readonly claims: ClaimRepository | null,
    @Inject(MAIL) private readonly mail: MailConfig | undefined,
    @Inject(TELEMETRY) private readonly telemetry: Telemetry,
  ) {}

  onModuleInit() {
    const claims = this.claims
    if (!claims || !this.mail) return
    const send = claimMailer(this.mail, readProvider())
    this.stop = every(
      15000,
      async () => {
        while (await claims.mailOne(send));
      },
      this.telemetry.jobFailed('claim-delivery'),
    )
  }

  onModuleDestroy() {
    this.stop?.()
  }
}
