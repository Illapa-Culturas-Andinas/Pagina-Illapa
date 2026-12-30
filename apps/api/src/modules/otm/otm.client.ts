import type { OtmConfig } from '../../core/config.js'
import { UpstreamError, type Upstream } from '../../core/upstream.js'
import type { ItinerariesQuery } from './otm.contract.js'

/** El OTM no acepta el acceso configurado. */
export class OtmDenied extends Error {}
/** El OTM respondió algo que no es lo que se le pidió. */
export class OtmUnexpected extends Error {}

/** Un itinerario tal como lo devuelve el OTM; cualquier campo puede faltar. */
export interface OtmNode {
  id: string
  name?: string | null
  description?: string | null
  descriptionShort?: string | null
  updatedAt?: string | null
}

export interface OtmConnection {
  totalCount?: number | null
  pageInfo: { hasNextPage: boolean; endCursor?: string | null }
  edges: { node: OtmNode }[]
}

/**
 * Las dos únicas operaciones que la API envía al OTM. Son textos fijos: la primera solo lee, y la
 * segunda solo abre sesión. Nada de lo que escribe quien usa el panel puede cambiarlas.
 *
 * Los tres `isNull` son los de la lista general del propio OTM: dejan fuera los itinerarios de
 * reservas, que son de clientes, los que alguien guardó solo para sí y los derivados de otro.
 */
const itinerariesQuery = `query WebItineraries($first: Int, $after: String, $name: String, $language: String) {
  itineraryRelayAll(
    first: $first
    after: $after
    filters: {
      nameLike: $name
      active: { exact: true }
      language: { id: $language }
      booking: { id: { isNull: true } }
      user: { id: { isNull: true } }
      itinerary: { id: { isNull: true } }
    }
    order: { name: ASC }
  ) {
    totalCount
    pageInfo { hasNextPage endCursor }
    edges { node { id name description descriptionShort updatedAt } }
  }
}`
const loginMutation = `mutation WebLogin($username: String!, $password: String!) {
  tokenAuth(username: $username, password: $password) {
    success
    token { token payload { exp } }
  }
}`

interface Reply {
  data?: Record<string, unknown> | null
  errors?: unknown[]
}
interface Login {
  success?: boolean
  token?: { token?: string; payload?: { exp?: unknown } | null } | null
}

/** Sin caducidad legible, la sesión se da por buena este tiempo. */
const sessionMs = 4 * 60_000
/** Tras un acceso rechazado no se insiste enseguida: repetir podría bloquear la cuenta. */
const deniedMs = 5 * 60_000

/** Cliente de lectura del GraphQL del OTM. La sesión vive en memoria y se renueva sola. */
export class OtmClient {
  private session?: { token: string; until: number }
  private pending?: Promise<string>
  private deniedUntil = 0

  constructor(
    private readonly config: OtmConfig,
    private readonly upstream: Pick<Upstream, 'json'>,
    private readonly now: () => number = Date.now,
  ) {}

  async itineraries({ language, search, after, limit }: ItinerariesQuery): Promise<OtmConnection> {
    const variables = { first: limit, after, name: search, language: language.toUpperCase() }
    const data = await this.read(itinerariesQuery, variables)
    const found = data.itineraryRelayAll as OtmConnection | null | undefined
    if (!Array.isArray(found?.edges) || typeof found.pageInfo?.hasNextPage !== 'boolean') throw new OtmUnexpected()
    return found
  }

  private async read(query: string, variables: object): Promise<Record<string, unknown>> {
    const { access } = this.config
    const reused = 'token' in access || Boolean(this.session && this.session.until > this.now())
    const first = await this.ask(query, variables, await this.token())
    if (first.data) return first.data
    // Una sesión que se reutilizaba pudo caducar antes de lo previsto: se abre otra y se repite una vez.
    if (!('token' in access) && reused) {
      this.session = undefined
      const second = await this.ask(query, variables, await this.token())
      if (second.data) return second.data
      if (second.denied) throw new OtmDenied()
    }
    throw first.denied ? new OtmDenied() : new OtmUnexpected()
  }

  /** `data` solo si la respuesta es completa; GraphQL informa de los errores con un 200. */
  private async ask(query: string, variables: object, token?: string) {
    try {
      const headers: Record<string, string> = token ? { Authorization: `${this.config.scheme} ${token}` } : {}
      const reply = (await this.upstream.json(this.config.url, headers, { query, variables })) as Reply | null
      return { data: reply?.errors?.length ? undefined : (reply?.data ?? undefined), denied: false }
    } catch (error) {
      if (error instanceof UpstreamError && (error.status === 401 || error.status === 403))
        return { data: undefined, denied: true }
      throw error
    }
  }

  private async token(): Promise<string> {
    const { access } = this.config
    if ('token' in access) return access.token
    if (this.session && this.session.until > this.now()) return this.session.token
    // Varias personas a la vez comparten la misma apertura de sesión.
    this.pending ??= this.login(access).finally(() => (this.pending = undefined))
    return this.pending
  }

  private async login(access: { username: string; password: string }): Promise<string> {
    if (this.now() < this.deniedUntil) throw new OtmDenied()
    const { data, denied } = await this.ask(loginMutation, access)
    const login = data?.tokenAuth as Login | null | undefined
    const token = login?.token?.token
    if (login?.success === false || denied || !token) {
      this.deniedUntil = this.now() + deniedMs
      throw new OtmDenied()
    }
    const expires = expiry(login?.token?.payload?.exp)
    // Medio minuto de margen para que no caduque en camino.
    this.session = { token, until: (expires ?? this.now() + sessionMs) - 30_000 }
    return token
  }
}

/** Caducidad del token: segundos desde 1970 o una fecha con zona. */
function expiry(value: unknown): number | undefined {
  if (typeof value === 'number') return value * 1000
  const at = typeof value === 'string' && /(Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN
  return Number.isNaN(at) ? undefined : at
}
