import { Inject, Injectable } from '@nestjs/common'
import { ApiFault, open, stored } from '../../core/fault.js'
import type { MailConfig } from '../../core/mail.client.js'
import { MAIL } from '../../core/tokens.js'
import type { Claim } from './claim.contract.js'
import { ClaimRepository } from './claim.repository.js'

export const CLAIM_REPOSITORY = Symbol('claim repository')

/**
 * Libro de reclamaciones: cada hoja se registra con su número, la lee el panel y el proveedor
 * la responde una sola vez. No hay borrado: el libro se conserva.
 */
@Injectable()
export class ClaimService {
  constructor(
    @Inject(CLAIM_REPOSITORY) private readonly claims: ClaimRepository | null,
    @Inject(MAIL) private readonly mail: MailConfig | undefined,
  ) {}

  /** 503 si el registro de formularios está desactivado. */
  assertOpen(): void {
    open(this.claims)
  }

  /** `mailed` dice si el servicio puede enviar correo: la web avisa al consumidor de si recibirá la copia. */
  async register(claim: Claim, key: string) {
    const record = await stored(() => open(this.claims).capture(claim, key))
    return { version: '1', ...record, mailed: Boolean(this.mail) }
  }

  async list(siteId: string | undefined, limit: number) {
    return { version: '1', items: await stored(() => open(this.claims).list(siteId, limit)) }
  }

  async answer(id: string, text: string): Promise<void> {
    const result = await stored(() => open(this.claims).answer(id, text))
    if (result === 'missing') throw new ApiFault('not_found', 404)
    if (result === 'answered') throw new ApiFault('already_answered', 409)
  }
}
