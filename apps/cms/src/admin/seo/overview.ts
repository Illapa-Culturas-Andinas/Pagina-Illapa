import type { Seo } from '@platform/contracts/client'
import type { PayloadRequest } from 'payload'
import type { Site } from '../../payload-types'
import { panelApi } from '../../shared/platform'
import { seoGrant } from '../../shared/seo'

export const periods = [7, 28, 90] as const
export type Days = (typeof periods)[number]

/** Resultados del sitio en la API: `off` si no está configurada y `error` si no responde. */
export async function readOverview(
  user: NonNullable<PayloadRequest['user']>,
  site: Site,
  days: Days,
  timeoutMs: number,
): Promise<Seo['SeoOverview'] | 'off' | 'error'> {
  const api = panelApi(user, { seo: seoGrant(site) })
  if (!api) return 'off'
  try {
    const signal = AbortSignal.timeout(timeoutMs)
    const { data } = await api.GET('/v1/seo/overview', { params: { query: { days } }, signal })
    return data ?? 'error'
  } catch {
    return 'error'
  }
}
