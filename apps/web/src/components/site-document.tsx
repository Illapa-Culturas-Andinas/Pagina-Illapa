import type { ReactNode } from 'react'
import type { Locale } from '../i18n'

export function SiteDocument({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <html lang={locale}><body>{children}</body></html>
}
