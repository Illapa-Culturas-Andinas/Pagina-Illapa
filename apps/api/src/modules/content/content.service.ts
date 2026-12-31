import { ApiFault } from '../../core/fault.js'
import { failure, log } from '../../core/log.js'
import type { ContentClient } from './content.client.js'
import type { ListQuery } from './content.contract.js'
import * as map from './content.mapper.js'

/** Plantilla de los tours en el CMS. */
const tourTemplate = 'tour'

/** Lo publicado en el CMS, para otros sistemas. `sites` son siempre los mercados que abarca la clave. */
export class ContentService {
  constructor(
    private readonly client: ContentClient | null,
    /** Dirección pública del CMS, para las imágenes que sirve él. */
    private readonly cms: string,
  ) {}

  async sites(sites: string[]) {
    const found = await this.ask(client => Promise.all(sites.map(client.site)))
    return { version: '1', items: found.flatMap(site => (site ? [map.site(site)] : [])) }
  }

  async categories(sites: string[]) {
    const found = await this.ask(client => client.categories(sites.join()))
    return { version: '1', items: (found?.items ?? []).map(item => map.category(item, this.cms)) }
  }

  tours = (sites: string[], query: ListQuery) =>
    this.list(sites, { ...query, type: tourTemplate }, item => map.tourSummary(item, this.cms))

  pages = (sites: string[], query: ListQuery) => this.list(sites, query, item => map.pageSummary(item, this.cms))

  async tour(sites: string[], id: number) {
    const found = await this.document(sites, id)
    if (found.page.template !== tourTemplate) throw new ApiFault('not_found', 404)
    return { version: '1', item: map.tour(found, this.cms) }
  }

  async page(sites: string[], id: number) {
    return { version: '1', item: map.page(await this.document(sites, id), this.cms) }
  }

  private async list<Item>(
    sites: string[],
    { type, categoryId, search, minDays, maxDays, maxPrice, updatedAfter, after, limit }: ListQuery,
    item: (page: Parameters<typeof map.pageSummary>[0]) => Item,
  ) {
    const found = await this.ask(client =>
      client.pages({
        sites: sites.join(),
        template: type,
        category: categoryId,
        search,
        minDays,
        maxDays,
        maxPrice,
        updatedAfter,
        after,
        limit,
      }),
    )
    const { items, next, more } = found ?? { items: [], next: null, more: false }
    return { version: '1', items: items.map(item), next: next === null ? null : String(next), more }
  }

  /** La página de un mercado que la clave no abarca responde como si no existiera. */
  private async document(sites: string[], id: number) {
    const found = await this.ask(client => client.page(id))
    if (!found || !sites.includes(found.siteId)) throw new ApiFault('not_found', 404)
    return found
  }

  private async ask<Result>(work: (client: ContentClient) => Promise<Result>): Promise<Result> {
    if (!this.client) throw new ApiFault('content_off', 503)
    try {
      return await work(this.client)
    } catch (error) {
      log().warn(failure(error), 'content unavailable')
      throw new ApiFault('temporarily_unavailable', 503)
    }
  }
}
