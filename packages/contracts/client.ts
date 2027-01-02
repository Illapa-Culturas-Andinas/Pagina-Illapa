import createClient from 'openapi-fetch'
import type { components as AssistantComponents, paths as AssistantPaths } from './generated/assistant-v1.js'
import type { paths as ClaimPaths } from './generated/claim-v1.js'
import type { paths as InquiryPaths } from './generated/inquiry-v1.js'
import type { components as IntegrationComponents, paths as IntegrationPaths } from './generated/integrations-v1.js'
import type { components as KeyComponents, paths as KeyPaths } from './generated/keys-v1.js'
import type { components as OtmComponents, paths as OtmPaths } from './generated/otm-v1.js'
import type { components as ReviewComponents, paths as ReviewPaths } from './generated/reviews-v1.js'
import type { components as SeoComponents, paths as SeoPaths } from './generated/seo-v1.js'
import type { paths as WebhookPaths } from './generated/webhooks-v1.js'

/** Todas las rutas de la API de la plataforma, tal como las describen sus contratos OpenAPI. */
export type ApiPaths = InquiryPaths &
  ClaimPaths &
  WebhookPaths &
  AssistantPaths &
  ReviewPaths &
  IntegrationPaths &
  KeyPaths &
  OtmPaths &
  SeoPaths

/** Lo que el asistente propone para el SEO de una página, para revisar. */
export type SeoProposal = AssistantComponents['schemas']['SeoProposal']

/** Reseñas de un lugar tal como las entrega `/v1/reviews`. */
export type ReviewsPage = ReviewComponents['schemas']['ReviewsPage']
export type Review = ReviewComponents['schemas']['Review']

/** Lo que la API entrega a otros sistemas: tours, páginas, leads… */
export type Integration = IntegrationComponents['schemas']

/** Clave de la API tal como la ve el panel, y lo que se pide para crearla. */
export type KeyItem = KeyComponents['schemas']['KeyItem']
export type NewKey = KeyComponents['schemas']['NewKey']
/** Qué se hizo con una clave en una hora, y lo que se sale de lo normal. */
export type KeyUse = KeyComponents['schemas']['KeyUse']
export type KeySignal = KeyComponents['schemas']['KeySignal']

/** Itinerarios del OTM tal como los lee el panel en `/v1/otm/itineraries`. */
export type OtmItinerariesPage = OtmComponents['schemas']['ItinerariesPage']
export type OtmItinerary = OtmComponents['schemas']['OtmItinerary']

/** Resultados de un sitio en los buscadores, tal como los lee el panel en `/v1/seo`. */
export type Seo = SeoComponents['schemas']

/**
 * Qué puede leer de un sitio quien usa el panel. Lo firma el CMS dentro del token (`seo`), a partir de la
 * ficha del sitio: la API no acepta otra propiedad ni otra dirección.
 */
export interface SeoGrant {
  siteId: string
  /** Dirección pública del sitio: la velocidad solo se mide en sus páginas. */
  url: string
  /** Dirección de la que se leen los resultados, si aún es otra (la web anterior). Por defecto, `url`. */
  measured?: string
  /** Propiedad de Search Console (`sc-domain:acme.example` o `https://www.acme.example/`). */
  searchConsole?: string
  /** Número de la propiedad de Google Analytics 4. */
  analytics?: string
}

/**
 * Cliente de la API de la plataforma. Es el único: la web y el panel lo usan en vez de escribir
 * `fetch` a mano, así que rutas, parámetros, cuerpos y respuestas se comprueban contra los contratos
 * (`generated/` sale de los archivos OpenAPI con `pnpm contracts:generate`).
 *
 * `token` es para las rutas del panel: se pide en cada llamada, porque caduca en minutos.
 */
export function platformApi(
  baseUrl: string,
  options: { token?: () => string | Promise<string>; fetch?: typeof fetch } = {},
) {
  const client = createClient<ApiPaths>({ baseUrl, fetch: options.fetch })
  const { token } = options
  if (token)
    client.use({
      async onRequest({ request }) {
        request.headers.set('Authorization', `Bearer ${await token()}`)
        return request
      },
    })
  return client
}

export type PlatformApi = ReturnType<typeof platformApi>

/**
 * Cabeceras de un envío público (consulta u hoja de reclamación) con su clave de idempotencia y, si
 * la comprobación contra robots está activada, la prueba de que lo envía una persona.
 * El origen lo pone el navegador y no se puede cambiar desde el código; fuera de un navegador
 * (pruebas) se pasa el de la web.
 */
export const submission = (key: string, token?: string, origin: string = globalThis.location?.origin ?? '') => ({
  header: { Origin: origin, 'Idempotency-Key': key, ...(token && { 'Turnstile-Token': token }) },
})
