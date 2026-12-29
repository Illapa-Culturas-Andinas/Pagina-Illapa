import { Inject, Injectable } from '@nestjs/common'
import { open, stored } from '../../core/fault.js'
import type { LeadsPage, LeadsQuery } from './leads.contract.js'
import type { LeadsRepository } from './leads.repository.js'

export const LEADS_REPOSITORY = Symbol('leads repository')

/** Leads para el CRM, por tandas: cada una dice desde dónde seguir. */
@Injectable()
export class LeadsService {
  constructor(@Inject(LEADS_REPOSITORY) private readonly leads: LeadsRepository | null) {}

  async page(query: LeadsQuery): Promise<LeadsPage> {
    const leads = open(this.leads)
    // Uno de más: así se sabe si quedan otros sin contarlos.
    const found = await stored(() => leads.after({ ...query, limit: query.limit + 1 }))
    const page = found.slice(0, query.limit)
    return {
      version: '1',
      items: page.map(({ lead }) => lead),
      // Sin novedades se devuelve el mismo cursor: el CRM siempre guarda `next`.
      next: page.at(-1)?.cursor ?? query.after ?? null,
      more: found.length > page.length,
    }
  }
}
