import {
  isPublicPageV2,
  publicPageV2Path,
  type PublicComponentInstanceV2,
  type PublicComponentV2,
  type PublicCompositionV2,
  type PublicImage,
  type PublicLinkV2,
  type PublicPageV2,
  type RichNode,
} from '../../../../packages/contracts/public-page-v2.ts'

import { publicSettingsImageV2Path } from '../../../../packages/contracts/public-settings-v2.ts'
import { previewImagePath } from '../../../../packages/contracts/preview-v1.ts'

export type { PublicComponentInstanceV2, PublicComponentV2, PublicCompositionV2, PublicImage, PublicLinkV2, PublicPageV2, RichNode }

/** TER-46/47: the CMS already sends components in their effective order (template
 * slots and local components combined, hidden instances removed). The web never
 * reorders or filters them; it only needs a stable React key per instance. */
export function componentKey(component: { instance?: PublicComponentInstanceV2 }, index: number): string {
  return component.instance ? `${component.instance.origin}:${component.instance.id}:${index}` : `page:${index}`
}

export type PublicPageV2Read =
  | { status: 'published'; page: PublicPageV2 }
  | { status: 'absent' }
  | { status: 'failed' }

const requestTimeoutMs = 5000
const failed: PublicPageV2Read = { status: 'failed' }

function parseCmsOrigin(raw: string | undefined): URL {
  const origin = new URL(raw ?? '')
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password) {
    throw new Error('Invalid CMS origin')
  }
  return origin
}

/** Returns the validated CMS origin without credentials, or null if missing/invalid. */
export function getCmsOrigin(): string | null {
  try {
    return parseCmsOrigin(process.env.CMS_BASE_URL).origin
  } catch {
    return null
  }
}

/** Resolves a CMS-relative asset path against a validated CMS origin without leaking credentials. */
export function resolveCmsAssetUrl(relativePath: string, origin?: string | null): string | null {
  if (!relativePath.startsWith('/') || relativePath.startsWith('//') || relativePath.includes('\\')) return null
  try {
    const base = parseCmsOrigin(origin ?? process.env.CMS_BASE_URL)
    const resolved = new URL(relativePath, base)
    // Only the CMS's own governed image routes, on the configured origin. The
    // preview route (HU-04) only answers URLs the CMS itself signed for a draft.
    if (resolved.origin !== new URL(base).origin || !['/public/v1/image', publicSettingsImageV2Path, previewImagePath].includes(resolved.pathname)) return null
    return resolved.toString()
  } catch {
    return null
  }
}

/** Reads a published v2 page for a specific siteId and canonical pathname with no-store for QA. */
export async function readPublicPageV2(siteId: string, pathname: string): Promise<PublicPageV2Read> {
  if (!siteId || !pathname.startsWith('/') || !pathname.endsWith('/')) {
    return failed
  }

  let origin: URL
  try {
    origin = parseCmsOrigin(process.env.CMS_BASE_URL)
  } catch {
    // The configured origin can contain credentials.
    return failed
  }

  try {
    const url = new URL(publicPageV2Path, origin)
    url.searchParams.set('siteId', siteId)
    url.searchParams.set('pathname', pathname)

    const response = await fetch(url, {
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(requestTimeoutMs),
    })

    if (response.status === 404) return { status: 'absent' }
    if (!response.ok) return failed

    const payload: unknown = await response.json()
    if (isPublicPageV2(payload) && payload.siteId === siteId && payload.pathname === pathname) {
      return { status: 'published', page: payload }
    }
  } catch {
    // Connection details and response bodies can contain credentials or private errors.
  }

  return failed
}
