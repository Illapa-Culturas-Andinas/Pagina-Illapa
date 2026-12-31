import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { open, stored } from '../../core/fault.js'
import { InquiryService } from '../inquiry/inquiry.service.js'
import type { Caller } from '../keys/keys.guard.js'
import type { Lead, LeadReceipt, LeadsPage, NewLead } from './leads.contract.js'
import type { LeadsRange, LeadsRepository } from './leads.repository.js'

export const LEADS_REPOSITORY = Symbol('leads repository')

/** Lo que lee una clave de prueba: dos leads inventados, con el mismo cursor que los de verdad. */
const samples = (siteId: string): { cursor: string; lead: Lead }[] =>
  [
    {
      id: '00000000-0000-4000-8000-000000000001',
      name: 'Persona de ejemplo',
      email: 'persona@example.test',
      message: 'Lead de prueba: ¿hay salida en mayo?',
      source: { path: '/tours/ejemplo/', title: 'Tour de ejemplo', tour: true },
      partner: null,
      createdAt: '2026-01-01T12:00:00.000Z',
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      name: 'Otra persona',
      email: 'otra@example.test',
      message: 'Lead de prueba enviado por una agencia.',
      source: null,
      partner: 'Agencia de ejemplo',
      createdAt: '2026-01-02T12:00:00.000Z',
    },
  ].map(lead => ({ cursor: `${Date.parse(lead.createdAt)}000_${lead.id}`, lead: { ...lead, siteId } }))

/** Leads para otros sistemas, por tandas: cada una dice desde dónde seguir. */
@Injectable()
export class LeadsService {
  constructor(
    @Inject(LEADS_REPOSITORY) private readonly leads: LeadsRepository | null,
    @Inject(InquiryService) private readonly inquiries: Pick<InquiryService, 'capture'>,
  ) {}

  async page(range: LeadsRange): Promise<LeadsPage> {
    const leads = open(this.leads)
    // Uno de más: así se sabe si quedan otros sin contarlos.
    return batch(await stored(() => leads.after({ ...range, limit: range.limit + 1 })), range)
  }

  sample([site]: string[], after: string | undefined, limit: number): LeadsPage {
    const pending = samples(site ?? 'ejemplo').filter(({ cursor }) => !after || cursor > after)
    return batch(pending, { after, limit })
  }

  /** Un lead de otro sistema es una consulta más: la lee el panel y avisa a ventas, con el nombre de su clave. */
  async register(lead: NewLead, key: string, caller: Caller): Promise<LeadReceipt> {
    if (caller.test) return { version: '1', id: randomUUID(), test: true }
    // La clave de idempotencia de una empresa no choca con la de otra ni con las de la web.
    const { id } = await this.inquiries.capture({ ...lead, website: '' }, `${caller.id}:${key}`, caller.name)
    return { version: '1', id, test: false }
  }
}

function batch(
  found: { cursor: string; lead: Lead }[],
  { after, limit }: { after?: string; limit: number },
): LeadsPage {
  const page = found.slice(0, limit)
  return {
    version: '1',
    items: page.map(({ lead }) => lead),
    // Sin novedades se devuelve el mismo cursor: quien lee siempre guarda `next`.
    next: page.at(-1)?.cursor ?? after ?? null,
    more: found.length > page.length,
  }
}
