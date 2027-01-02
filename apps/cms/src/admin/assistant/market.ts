'use client'
import { useTranslation } from '@payloadcms/ui'
import { useCallback, useRef } from 'react'
import { adminLanguages, type AdminLanguage } from '../../shared/i18n'

/** El idioma en que se escribe es el del sitio de la página, no el del panel. */
export function useMarketLanguage() {
  const { i18n } = useTranslation()
  const markets = useRef(new Map<number, AdminLanguage>())
  return useCallback(
    async (site: unknown): Promise<AdminLanguage> => {
      const id = Number(site && typeof site === 'object' ? (site as { id: unknown }).id : site)
      const panel = adminLanguages.find(language => language === i18n.language) ?? 'es'
      if (!id) return panel
      const known = markets.current.get(id)
      if (known) return known
      const response = await fetch(`/api/sites/${id}?depth=0&select[locale]=true`, { credentials: 'include' })
      if (!response.ok) return panel
      const { locale } = (await response.json()) as { locale?: AdminLanguage }
      if (!locale || !adminLanguages.includes(locale)) return panel
      markets.current.set(id, locale)
      return locale
    },
    [i18n.language],
  )
}
