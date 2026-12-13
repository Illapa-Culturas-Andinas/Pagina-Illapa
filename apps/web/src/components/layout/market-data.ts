import { connection } from 'next/server'
import { cache } from 'react'
import { fetchPublicHome } from '../../adapters/public-home'
import { getCmsOrigin } from '../../adapters/public-page-v2'
import { readPublicSettings } from '../../adapters/public-settings'
import type { Locale } from '../../i18n'
import { getMarketSite, sitesById } from '../../sites/registry'

export const getHome = cache(async (locale: Locale) => {
  await connection()
  return fetchPublicHome(getMarketSite(locale), '/', Object.values(sitesById))
})
export const getSettings = cache(async (locale: Locale) => {
  await connection()
  return readPublicSettings(getMarketSite(locale).id, locale, getCmsOrigin())
})
