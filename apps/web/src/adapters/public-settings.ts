import { isPublicSettingsV2 } from '../../../../packages/contracts/public-settings-v2.ts'

import type { Locale } from '../i18n'

/** A retracted site, menu target or image must disappear on the next request. */
export async function readPublicSettings(siteId: string, locale: Locale, origin: string | null) {
  if (!origin) return null
  try {
    const url = new URL('/public/v2/settings', origin)
    url.searchParams.set('siteId', siteId)
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000) })
    if (!response.ok) return null
    const body: unknown = await response.json()
    if (!isPublicSettingsV2(body) || body.siteId !== siteId) return null
    if (body.locale !== locale) console.warn('[public settings] Locale differs from route market for', siteId)
    return body
  } catch { return null }
}
