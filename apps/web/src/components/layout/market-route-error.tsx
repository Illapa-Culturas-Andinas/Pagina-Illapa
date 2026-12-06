'use client'

import type { Locale } from '../../i18n'

const messages = {
  en: { title: 'Page temporarily unavailable', retry: 'Try again' },
  es: { title: 'Página temporalmente no disponible', retry: 'Reintentar' },
  pt: { title: 'Página temporariamente indisponível', retry: 'Tentar novamente' },
}

export function MarketRouteError({ locale, retry }: { locale: Locale; retry: () => void }) {
  const copy = messages[locale]
  return <main role="alert">
    <h1>{copy.title}</h1>
    <button type="button" onClick={retry}>{copy.retry}</button>
  </main>
}
