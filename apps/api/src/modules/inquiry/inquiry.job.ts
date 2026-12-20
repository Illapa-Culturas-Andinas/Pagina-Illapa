import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common'
import type { Pool } from 'pg'
import { every } from '../../core/job.js'
import type { MailConfig } from '../../core/mail.client.js'
import { DATABASE, MAIL } from '../../core/tokens.js'
import { mailDelivery } from './inquiry.mail.js'
import { OutboxWorker } from './inquiry.outbox.js'

/** Aviso a ventas: vacía la cola de entrega cada pocos segundos y reintenta lo que falle. */
@Injectable()
export class InquiryDeliveryJob implements OnModuleInit, OnModuleDestroy {
  private stop?: () => void

  constructor(
    @Inject(DATABASE) private readonly pool: Pool | null,
    @Inject(MAIL) private readonly mail: MailConfig | undefined,
  ) {}

  onModuleInit() {
    if (!this.pool || !this.mail) return
    const worker = new OutboxWorker(this.pool, mailDelivery(this.mail))
    this.stop = every(15000, async () => {
      while (await worker.runOne());
    })
  }

  onModuleDestroy() {
    this.stop?.()
  }
}
