import { galleryItems, imageVariants, isPublicContentV1, type PublicContentV1 } from './public-content-v1.ts'
import { isPublicListingV1, isPublicSettingsV1, isPublicTermV1, type PublicListingV1, type PublicSettingsV1, type PublicTermV1 } from './public-catalog-v1.ts'
import { normalizePublicPathname } from './public-pathname-v1.ts'
import { isPublicErrorV1, type PublicErrorV1 } from './public-errors-v1.ts'
import { declarativeRecordsLimit, isDeclarativeRecordId, isDeclarativeType, isPublicRecordsV1, isPublicRecordV1, type PublicRecordsV1, type PublicRecordV1 } from './public-declarative-v1.ts'

export class PublicV1HttpError extends Error {
  readonly status: number
  /** The exact v1 error envelope of this status, or null: images answer with an
   * empty body, and anything else (a proxy page, another shape) is not exposed. */
  readonly body: PublicErrorV1 | null
  readonly code: PublicErrorV1['error']['code'] | null
  constructor(status: number, body: unknown) {
    super(`Public v1 HTTP ${status}`)
    this.status = status
    this.body = isPublicErrorV1(status, body) ? body : null
    this.code = this.body?.error.code ?? null
  }
}
export class PublicV1ContractError extends Error {}
export class PublicV1NetworkError extends Error {
  readonly cause: unknown
  constructor(cause: unknown) { super('Public v1 network failure'); this.cause = cause }
}
export class PublicV1TimeoutError extends Error {
  constructor() { super('Public v1 request timed out') }
}

const paths = new Set(['/public/v1/content', '/public/v1/listing', '/public/v1/settings', '/public/v1/term', '/public/v1/image', '/public/v1/records', '/public/v1/record'])
const models = new Set(['tours', 'destinations', 'experiences', 'articles', 'pages', 'categories', 'tags'])
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const site = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
type Params = Record<string, string | number | undefined>

type PendingResponse = { controller: AbortController; timer: ReturnType<typeof setTimeout>; deadline: number }
const pending = new WeakMap<Response, PendingResponse>()

function finish(response: Response) {
  const state = pending.get(response)
  if (state) clearTimeout(state.timer)
  pending.delete(response)
}
export const finishPublicV1Response = finish
function discard(response: Response) {
  pending.get(response)?.controller.abort()
  finish(response)
}

async function consume<T>(response: Response, read: () => Promise<T>): Promise<T> {
  const state = pending.get(response)
  if (!state) throw new PublicV1ContractError('Unmanaged public v1 response')
  const remaining = state.deadline - Date.now()
  if (remaining <= 0 || state.controller.signal.aborted) {
    discard(response)
    throw new PublicV1TimeoutError()
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  let completed = false
  try {
    const value = await Promise.race([read(), new Promise<T>((_, reject) => {
      timer = setTimeout(() => { state.controller.abort(); reject(new PublicV1TimeoutError()) }, remaining)
    })])
    if (state.controller.signal.aborted || Date.now() >= state.deadline) throw new PublicV1TimeoutError()
    completed = true
    return value
  } catch (error) {
    if (state.controller.signal.aborted) throw new PublicV1TimeoutError()
    throw error
  } finally {
    if (timer) clearTimeout(timer)
    if (completed) finish(response)
    else discard(response)
  }
}

/** The parameters to send: a closed set for the operation, with routes in the
 * canonical form the server answers with. The caller's object is not changed.
 */
function validateParams(path: string, params: Params): Params {
  if (!paths.has(path) || !params || typeof params !== 'object' || Array.isArray(params)) throw new PublicV1ContractError('Invalid public v1 operation')
  const allowed = path === '/public/v1/records' ? ['siteId', 'type', 'page', 'limit'] : path === '/public/v1/record' ? ['siteId', 'type', 'id'] :
    path.endsWith('/listing') ? ['siteId', 'model', 'category', 'tag', 'related', 'page', 'limit'] :
    path.endsWith('/image') ? ['siteId', 'pathname', 'section', 'slot', 'item', 'brand', 'model', 'term', 'variant', 'generation'] :
    path.endsWith('/content') ? ['siteId', 'pathname'] : path.endsWith('/term') ? ['siteId', 'model', 'slug'] : ['siteId']
  if (Object.keys(params).some(key => !allowed.includes(key))) throw new PublicV1ContractError('Unexpected public v1 parameter')
  const sent = { ...params }
  for (const [key, label] of [['pathname', 'pathname'], ['related', 'related pathname']] as const) {
    if (sent[key] === undefined) continue
    const canonical = normalizePublicPathname(sent[key])
    if (canonical === null) throw new PublicV1ContractError(`Invalid ${label}`)
    sent[key] = canonical
  }
  const { siteId, pathname, model, category, tag, related, page, limit } = sent
  if (typeof siteId !== 'string' || siteId.length > 64 || !site.test(siteId)) throw new PublicV1ContractError('Invalid siteId')
  const term = (value: unknown) => typeof value === 'string' && value.length <= 80 && slug.test(value)
  const taxonomy = model === 'categories' || model === 'tags'
  if (path.endsWith('/content') && pathname === undefined) throw new PublicV1ContractError('Invalid pathname')
  if (path.endsWith('/term') && (!taxonomy || !term(params.slug))) throw new PublicV1ContractError('Invalid term')
  if (path.endsWith('/listing')) {
    if (typeof model !== 'string' || !models.has(model)) throw new PublicV1ContractError('Invalid model')
    for (const value of [category, tag]) if (value !== undefined && (typeof value !== 'string' || value.length > 80 || !slug.test(value))) throw new PublicV1ContractError('Invalid taxonomy filter')
    if (taxonomy && (category !== undefined || tag !== undefined || related !== undefined)) throw new PublicV1ContractError('Taxonomy listings cannot be filtered')
    if (page !== undefined && (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 100)) throw new PublicV1ContractError('Invalid page')
    if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 25)) throw new PublicV1ContractError('Invalid limit')
  }
  if (path.endsWith('/image') && !validImage(sent, term)) throw new PublicV1ContractError('Invalid image parameters')
  if (path === '/public/v1/records' || path === '/public/v1/record') {
    if (!isDeclarativeType(params.type)) throw new PublicV1ContractError('Invalid declarative type')
    if (path === '/public/v1/record' && !isDeclarativeRecordId(params.id)) throw new PublicV1ContractError('Invalid record id')
    if (page !== undefined && (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > 100)) throw new PublicV1ContractError('Invalid page')
    if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > declarativeRecordsLimit)) throw new PublicV1ContractError('Invalid limit')
  }
  return sent
}

/** Exactly one image target, mirroring the server's closed query. */
function validImage(params: Params, term: (value: unknown) => boolean) {
  const { siteId: _, variant, generation, ...target } = params
  const set = Object.keys(target).filter(key => target[key] !== undefined)
  const only = (...keys: string[]) => set.every(key => keys.includes(key))
  const index = (value: unknown, max: number) => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
  if (!(imageVariants as readonly unknown[]).includes(variant) || typeof generation !== 'string' || !/^[a-f0-9]{32}$/.test(generation)) return false
  if (target.brand !== undefined) return (target.brand === 'logo' || target.brand === 'favicon') && only('brand')
  if (target.model !== undefined || target.term !== undefined) {
    return (target.model === 'categories' || target.model === 'tags') && term(target.term) && only('model', 'term')
  }
  if (target.pathname === undefined) return false
  if (target.slot === undefined) {
    return index(target.section, 99) && (target.item === undefined || index(target.item, galleryItems - 1)) && only('pathname', 'section', 'item')
  }
  if (target.slot === 'gallery') return index(target.item, 99) && only('pathname', 'slot', 'item')
  return (target.slot === 'hero' || target.slot === 'social') && only('pathname', 'slot')
}

export async function requestPublicV1(fetcher: typeof fetch, baseUrl: string, method: string, path: string, params: Params, timeoutMs: number): Promise<Response> {
  const sent = validateParams(path, params)
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647) throw new PublicV1ContractError('Invalid timeout')
  let url: URL
  try {
    url = new URL(path, baseUrl)
    if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== path || url.username || url.password ||
      url.search || url.hash || new URL(baseUrl).pathname !== '/') throw new Error('Unsupported CMS base URL')
  } catch { throw new PublicV1ContractError('Invalid CMS base URL') }
  for (const [key, value] of Object.entries(sent)) if (value !== undefined) url.searchParams.set(key, String(value))
  const controller = new AbortController()
  let rejectTimeout: (error: PublicV1TimeoutError) => void = () => {}
  const timedOut = new Promise<never>((_, reject) => { rejectTimeout = reject })
  const timer = setTimeout(() => { controller.abort(); rejectTimeout(new PublicV1TimeoutError()) }, timeoutMs)
  const deadline = Date.now() + timeoutMs
  let response: Response
  try { response = await Promise.race([fetcher(url, { method, cache: 'no-store', redirect: 'error', signal: controller.signal }), timedOut]) }
  catch (error) {
    clearTimeout(timer)
    if (controller.signal.aborted) throw new PublicV1TimeoutError()
    throw new PublicV1NetworkError(error)
  }
  pending.set(response, { controller, timer, deadline })
  if (controller.signal.aborted || Date.now() >= deadline) {
    discard(response)
    throw new PublicV1TimeoutError()
  }
  if (!response.ok) {
    let body: unknown = null
    if (!path.endsWith('/image')) {
      try { body = await consume(response, () => response.json()) }
      catch (error) { if (error instanceof PublicV1TimeoutError) throw error }
    } else discard(response)
    throw new PublicV1HttpError(response.status, body)
  }
  return response
}

export async function parsePublicV1Json(response: Response, kind: 'content' | 'listing' | 'settings' | 'term' | 'records' | 'record', timeoutMs: number, expected: Params): Promise<PublicContentV1 | PublicListingV1 | PublicSettingsV1 | PublicTermV1 | PublicRecordsV1 | PublicRecordV1> {
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    discard(response)
    throw new PublicV1ContractError('Unexpected JSON content type')
  }
  let value: unknown
  try { value = await consume(response, () => response.json()) }
  catch (error) { if (error instanceof PublicV1TimeoutError) throw error; throw new PublicV1ContractError('Invalid JSON response') }
  if (kind === 'content' && isPublicContentV1(value) && value.siteId === expected.siteId &&
    value.pathname === normalizePublicPathname(expected.pathname)) return value
  if (kind === 'listing' && isPublicListingV1(value) && value.siteId === expected.siteId &&
    value.model === expected.model && value.page === (expected.page ?? 1) &&
    value.items.length <= Number(expected.limit ?? 10)) return value
  if (kind === 'settings' && isPublicSettingsV1(value) && value.siteId === expected.siteId) return value
  if (kind === 'term' && isPublicTermV1(value) && value.siteId === expected.siteId &&
    value.model === expected.model && value.slug === expected.slug) return value
  if (kind === 'records' && isPublicRecordsV1(value) && value.siteId === expected.siteId && value.type === expected.type &&
    value.page === (expected.page ?? 1) && value.items.length <= Number(expected.limit ?? 10)) return value
  if (kind === 'record' && isPublicRecordV1(value) && value.siteId === expected.siteId && value.type === expected.type &&
    value.id === expected.id) return value
  throw new PublicV1ContractError('Invalid public v1 response')
}

export function validatePublicV1Image(response: Response): void {
  if (response.headers.get('content-type')?.toLowerCase().split(';')[0].trim() !== 'image/webp') {
    discard(response)
    throw new PublicV1ContractError('Unexpected image content type')
  }
}

export function readPublicV1Image(response: Response, timeoutMs: number): Promise<ArrayBuffer> {
  validatePublicV1Image(response)
  return consume(response, () => response.arrayBuffer())
}
