
import {
  isListingCursorV2, isPublicCategoriesV2, isPublicComponentsV2, isPublicListingV2, isPublicRouteV2, isSiteIdV2,
  listingDefaultLimit, listingMaxLimit, type PublicCategoriesV2, type PublicComponentsV2, type PublicListingV2, type PublicRouteV2,
} from './public-navigation-v2.ts'
import { isPublicPageV2, type PublicPageV2 } from './public-page-v2.ts'
import { normalizePublicPathname } from './public-pathname-v1.ts'
import { isPublicSettingsV2, type PublicSettingsV2 } from './public-settings-v2.ts'
import { isPublicErrorV1, type PublicErrorV1 } from './public-errors-v1.ts'

export class PublicV2ContractError extends Error {}
export class PublicV2UnavailableError extends Error {}
export class PublicV2HttpError extends Error {
  readonly status: number
  readonly body: PublicErrorV1 | null
  constructor(status: number, body: unknown) {
    super('Public v2 request failed')
    this.status = status
    this.body = isPublicErrorV1(status, body) ? body : null
  }
}

type Responses = {
  getRoute: PublicRouteV2; getCategories: PublicCategoriesV2; getListing: PublicListingV2; getComponents: PublicComponentsV2
  getPage: PublicPageV2; getSettings: PublicSettingsV2; getSettingsImage: ArrayBuffer; headSettingsImage: void
}
type Params = Record<string, string | number | undefined>

function prepare(operation: keyof Responses, params: Params, keys: readonly string[]) {
  const sent = { ...params }
  if (Object.keys(sent).some(key => !keys.includes(key)) || (keys.includes('siteId') && !isSiteIdV2(sent.siteId))) {
    throw new PublicV2ContractError('Invalid public v2 parameters')
  }
  for (const name of ['path', 'pathname', 'category']) {
    if (!keys.includes(name)) continue
    const path = normalizePublicPathname(sent[name])
    if (!path || (name === 'category' && path === '/')) throw new PublicV2ContractError('Invalid public route')
    sent[name] = path
  }
  if (operation === 'getListing' && ((sent.limit !== undefined &&
    (typeof sent.limit !== 'number' || !Number.isInteger(sent.limit) || sent.limit < 1 || sent.limit > listingMaxLimit)) ||
    (sent.cursor !== undefined && !isListingCursorV2(sent.cursor)))) throw new PublicV2ContractError('Invalid listing parameters')
  if (operation === 'getSettingsImage' || operation === 'headSettingsImage') {
    if (sent.brand !== 'favicon' || !['original', 'card', 'hero'].includes(String(sent.variant)) ||
      typeof sent.generation !== 'string' || !/^[a-f0-9]{32}$/.test(sent.generation)) throw new PublicV2ContractError('Invalid image parameters')
  }
  return sent
}

const valid = {
  getRoute: (value, params) => isPublicRouteV2(value) && value.siteId === params.siteId && value.pathname === params.path,
  getPage: (value, params) => isPublicPageV2(value) && value.siteId === params.siteId && value.pathname === params.pathname,
  getCategories: (value, params) => isPublicCategoriesV2(value) && value.siteId === params.siteId,
  getListing: (value, params) => isPublicListingV2(value) && value.siteId === params.siteId && value.category === params.category &&
    value.items.length <= Number(params.limit ?? listingDefaultLimit) && value.nextCursor !== params.cursor,
  getSettings: (value, params) => isPublicSettingsV2(value) && value.siteId === params.siteId,
  getComponents: value => isPublicComponentsV2(value),
} satisfies Record<Exclude<keyof Responses, 'getSettingsImage' | 'headSettingsImage'>, (value: unknown, params: Params) => boolean>

export class PublicV2Transport {
  private readonly origin: string
  private readonly fetcher: typeof fetch
  private readonly timeoutMs: number

  constructor(origin: string, fetcher: typeof fetch, timeoutMs: number) {
    this.origin = origin
    this.fetcher = fetcher
    this.timeoutMs = timeoutMs
  }

  async request<K extends keyof Responses>(operation: K, method: string, path: string, params: Params, keys: string[]): Promise<Responses[K]> {
    const sent = prepare(operation, params, keys)
    const base = URL.parse(this.origin)
    if (!base || !['http:', 'https:'].includes(base.protocol) || base.username || base.password ||
      base.pathname !== '/' || base.search || base.hash || !Number.isSafeInteger(this.timeoutMs) ||
      this.timeoutMs < 1 || this.timeoutMs > 2147483647) throw new PublicV2ContractError('Invalid public v2 client configuration')
    const url = new URL(path, base)
    for (const [name, value] of Object.entries(sent)) if (value !== undefined) url.searchParams.set(name, String(value))

    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new PublicV2UnavailableError('Public v2 request timed out'))
        controller.abort()
      }, this.timeoutMs)
    })
    try {
      return await Promise.race([this.read(operation, url, method, sent, controller.signal), timeout]) as Responses[K]
    } finally {
      clearTimeout(timer)
    }
  }

  private async read(operation: keyof Responses, url: URL, method: string, params: Params, signal: AbortSignal) {
    let response: Response
    try { response = await this.fetcher(url, { method, signal, cache: 'no-store', redirect: 'error' }) }
    catch { throw new PublicV2UnavailableError('Public v2 request unavailable') }
    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok) {
      const body: unknown = contentType === 'application/json' ? await response.json().catch(() => null) : null
      if (contentType !== 'application/json') await response.body?.cancel()
      throw new PublicV2HttpError(response.status, body)
    }
    if (operation === 'getSettingsImage' || operation === 'headSettingsImage') {
      if (contentType !== 'image/webp') {
        await response.body?.cancel()
        throw new PublicV2ContractError('Unexpected public image content type')
      }
      if (method === 'HEAD') {
        await response.body?.cancel()
        return
      }
      return response.arrayBuffer()
    }
    if (contentType !== 'application/json') {
      await response.body?.cancel()
      throw new PublicV2ContractError('Unexpected public JSON content type')
    }
    const value: unknown = await response.json().catch(() => { throw new PublicV2ContractError('Invalid public JSON') })
    if (!valid[operation](value, params)) throw new PublicV2ContractError('Invalid public v2 response')
    return value
  }
}
