'use client'
import { useTranslation } from '@payloadcms/ui'
import type { AdminLanguage } from '../../shared/i18n'
import { rememberSite } from '../shared/siteCookie'

export type SiteOption = { id: number; name: string; locale: AdminLanguage }

/** Pasa a trabajar en un sitio (o en todos, con `null`), con el panel en su idioma. */
export function useChooseSite() {
  const { i18n, switchLanguage } = useTranslation()
  return async (site: SiteOption | null) => {
    rememberSite(site?.id ?? null)
    if (site && site.locale !== i18n.language) await switchLanguage?.(site.locale)
  }
}
