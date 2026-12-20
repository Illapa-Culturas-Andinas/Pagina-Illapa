import type { Upstream } from '../../core/upstream.js'

/** Terra, la API de contenido de Tripadvisor (la antigua «Content API» está retirada). */
export class TripadvisorClient {
  constructor(
    private readonly key: string,
    private readonly upstream: Upstream,
    private readonly baseUrl = 'https://terra.tripadvisor.com',
  ) {}

  location(id: string, language: string): Promise<unknown> {
    return this.get(`/api/locations/${encodeURIComponent(id)}?locale=${language}`)
  }

  reviews(id: string, language: string, count: number): Promise<unknown> {
    return this.get(`/api/locations/${encodeURIComponent(id)}/reviews?language=${language}&size=${count}`)
  }

  private get(path: string) {
    return this.upstream.json(`${this.baseUrl}${path}`, { 'X-API-Key': this.key })
  }
}
