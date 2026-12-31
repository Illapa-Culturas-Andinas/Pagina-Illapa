import {
  publicPaths,
  type PageList,
  type PublicCategories,
  type PublicDocument,
  type PublicSite,
} from '@platform/contracts/content'
import type { ContentConfig } from '../../core/config.js'
import { UpstreamError, type Upstream } from '../../core/upstream.js'

/** Tiempo que se reutiliza una lectura: un cambio publicado tarda esto, como mucho, en verse. */
const freshMs = 60_000
const capacity = 500

type Query = Record<string, string | number | undefined>

/**
 * Lee del CMS lo publicado, por su contrato público y por la red interna. Las respuestas se reutilizan un
 * minuto y las peticiones iguales que llegan a la vez se hacen una sola vez: muchas empresas leyendo el mismo
 * catálogo no cargan el CMS.
 */
export class ContentClient {
  private readonly kept = new Map<string, { until: number; reply: Promise<unknown> }>()

  constructor(
    private readonly config: Pick<ContentConfig, 'url' | 'readerSecret'>,
    private readonly upstream: Pick<Upstream, 'json'>,
    private readonly now: () => number = Date.now,
  ) {}

  site = (site: string) => this.read<PublicSite>(publicPaths.site, { site })
  pages = (query: Query) => this.read<PageList>(publicPaths.pages, query)
  page = (id: number) => this.read<PublicDocument>(publicPaths.document, { id })
  categories = (sites: string) => this.read<PublicCategories>(publicPaths.categories, { sites })

  /** La respuesta del CMS, o `null` si dice que no existe. */
  private read<Body>(path: string, query: Query): Promise<Body | null> {
    const given = Object.entries(query).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)]]))
    const address = `${path}?${new URLSearchParams(given)}`
    const kept = this.kept.get(address)
    if (kept && kept.until > this.now()) return kept.reply as Promise<Body | null>
    this.kept.delete(address)
    // Al llenarse sale la más antigua: el mapa conserva el orden de llegada.
    if (this.kept.size >= capacity) this.kept.delete(this.kept.keys().next().value!)
    const { url, readerSecret } = this.config
    const headers: Record<string, string> = readerSecret ? { 'X-Platform-Reader': readerSecret } : {}
    const reply = this.upstream.json(url + address, headers).catch((error: unknown) => {
      if (error instanceof UpstreamError && error.status === 404) return null
      // Un fallo no se recuerda: la siguiente petición vuelve a intentarlo.
      this.kept.delete(address)
      throw error
    })
    this.kept.set(address, { until: this.now() + freshMs, reply })
    return reply as Promise<Body | null>
  }
}
