import { Inject, Injectable } from '@nestjs/common'
import { ApiFault, open, stored } from '../../core/fault.js'
import type { Inquiry } from './inquiry.contract.js'
import { InquiryRepository } from './inquiry.repository.js'

export const INQUIRY_REPOSITORY = Symbol('inquiry repository')

/** Consultas de la web: se registran, las lee el panel y se borran cuando ya se atendieron. */
@Injectable()
export class InquiryService {
  constructor(@Inject(INQUIRY_REPOSITORY) private readonly inquiries: InquiryRepository | null) {}

  /** 503 si el registro de formularios está desactivado. */
  assertOpen(): void {
    open(this.inquiries)
  }

  /** `partner`: la empresa que la envía con su clave de API, si no viene de la web. */
  async capture(inquiry: Inquiry, key: string, partner?: string) {
    const id = await stored(() => open(this.inquiries).capture(inquiry, key, partner))
    return { version: '1', id, status: 'pending_delivery' }
  }

  async list(siteId: string | undefined, limit: number) {
    return { version: '1', items: await stored(() => open(this.inquiries).list(siteId, limit)) }
  }

  async remove(id: string): Promise<void> {
    if (!(await stored(() => open(this.inquiries).remove(id)))) throw new ApiFault('not_found', 404)
  }
}
