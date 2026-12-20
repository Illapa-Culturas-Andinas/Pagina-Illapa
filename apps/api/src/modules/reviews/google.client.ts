import type { Upstream } from '../../core/upstream.js'

/** Solo lo que se muestra: Google cobra según los campos pedidos, y las reseñas son el tramo más caro. */
const fields = ['id', 'displayName', 'rating', 'userRatingCount', 'googleMapsUri', 'googleMapsLinks', 'reviews']

/** Places API (New). La clave va en una cabecera, nunca en la dirección. */
export class GooglePlacesClient {
  constructor(
    private readonly key: string,
    private readonly upstream: Upstream,
    private readonly baseUrl = 'https://places.googleapis.com',
  ) {}

  place(id: string, language: string): Promise<unknown> {
    return this.upstream.json(`${this.baseUrl}/v1/places/${encodeURIComponent(id)}?languageCode=${language}`, {
      'X-Goog-Api-Key': this.key,
      'X-Goog-FieldMask': fields.join(','),
    })
  }
}
