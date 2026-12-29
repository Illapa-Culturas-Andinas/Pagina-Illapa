import { ApiFault } from '../../core/fault.js'
import { failure, log } from '../../core/log.js'
import { OtmDenied, type OtmClient, type OtmNode } from './otm.client.js'
import type { ItinerariesQuery, OtmItinerariesPage, OtmItinerary } from './otm.contract.js'
import { linesOf, splitDescription } from './otm.text.js'

export const OTM_CLIENT = Symbol('OTM_CLIENT')

const itinerary = (node: OtmNode): OtmItinerary => ({
  id: String(node.id),
  title: linesOf(node.name).join(' '),
  summary: linesOf(node.descriptionShort).join(' '),
  ...splitDescription(node.description),
  updatedAt: node.updatedAt ?? null,
})

/** Itinerarios del OTM para el panel. No se guarda nada: cada búsqueda lee el OTM. */
export class OtmService {
  constructor(private readonly client: Pick<OtmClient, 'itineraries'> | null) {}

  async itineraries(query: ItinerariesQuery): Promise<OtmItinerariesPage> {
    if (!this.client) throw new ApiFault('otm_off', 503)
    try {
      const { edges, pageInfo, totalCount } = await this.client.itineraries(query)
      const items = edges.map(edge => itinerary(edge.node)).filter(item => item.title)
      return {
        version: '1',
        items,
        total: totalCount ?? items.length,
        next: pageInfo.hasNextPage ? (pageInfo.endCursor ?? null) : null,
      }
    } catch (error) {
      const denied = error instanceof OtmDenied
      log().warn({ denied, ...failure(error) }, 'otm unavailable')
      throw new ApiFault(denied ? 'otm_denied' : 'otm_failed', 502)
    }
  }
}
