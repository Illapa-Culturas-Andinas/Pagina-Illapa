import type { RichNode } from './public-content-v1.ts'

export type PublicProfileLinkV2 = { pathname: string; title: string }
export type PublicProfileScalarV2 = string | number | boolean
export type PublicProfileRowV2 = Record<string, PublicProfileScalarV2 | RichNode | PublicProfileLinkV2>
export type PublicProfileValueV2 = PublicProfileScalarV2 | RichNode | PublicProfileLinkV2 | PublicProfileRowV2 | PublicProfileRowV2[]
/** Explicit public profile envelope. Source IDs, authors, votes, commercial
 * references and verification evidence never belong to its data contract. */
export type PublicProfileV2 = {
  key: string
  kind: 'generic' | 'home' | 'institutional' | 'commercial-hub' | 'library' | 'tour' | 'destination' | 'experience' | 'article' | 'category-landing' | 'declarative'
  version: number
  data: Record<string, PublicProfileValueV2>
}
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const scalar = (value: unknown) => typeof value === 'string' && value.length <= 50000 || typeof value === 'number' && Number.isSafeInteger(value) || typeof value === 'boolean'
const rich = (value: unknown, depth = 0): boolean => depth <= 30 && record(value) && typeof value.type === 'string' &&
  (value.children === undefined || Array.isArray(value.children) && value.children.length <= 1000 && value.children.every(child => rich(child, depth + 1)))
const link = (value: unknown) => record(value) && Object.keys(value).every(key => ['pathname', 'title'].includes(key)) &&
  typeof value.pathname === 'string' && /^\/[a-z0-9/-]*\/$|^\/$/.test(value.pathname) && typeof value.title === 'string'
const row = (value: unknown) => record(value) && Object.keys(value).length <= 40 && Object.values(value).every(item => scalar(item) || rich(item) || link(item))
const keys: Record<Exclude<PublicProfileV2['kind'], 'declarative'>, string[]> = {
  generic: [], home: [], institutional: [], 'commercial-hub': [], library: [], 'category-landing': [],
  tour: ['durationDays', 'itinerary', 'inclusions', 'exclusions', 'difficulty', 'faq', 'cta'],
  destination: ['geographicDescription', 'parent'], experience: ['activityIdentity'],
  article: ['primaryTopic', 'searchIntent', 'authorName', 'editorialKind', 'sources', 'reviewedAt', 'contentUpdatedAt'],
}
export function isPublicProfileV2(value: unknown): value is PublicProfileV2 {
  if (!record(value) || Object.keys(value).some(key => !['key', 'kind', 'version', 'data'].includes(key)) ||
    typeof value.key !== 'string' || !Number.isSafeInteger(value.version) || Number(value.version) < 1 || !record(value.data)) return false
  if (value.kind === 'declarative') return /^declarative:[a-z][a-z0-9-]{0,47}$/.test(value.key) && Object.keys(value.data).length <= 40 && Object.values(value.data).every(scalar)
  if (typeof value.kind !== 'string' || !Object.hasOwn(keys, value.kind) || value.key !== value.kind) return false
  const allowed = keys[value.kind as keyof typeof keys]
  if (Object.keys(value.data).some(key => !allowed.includes(key))) return false
  if (value.data.cta != null && (!record(value.data.cta) || Object.keys(value.data.cta).some(key => key !== 'label'))) return false
  return Object.values(value.data).every(item => scalar(item) || rich(item) || link(item) || row(item) || Array.isArray(item) && item.length <= 100 && item.every(row))
}
