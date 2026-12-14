'use client'
import { usePathname } from 'next/navigation'
import { Notice } from '../../components/notice'
import { messagesFor } from '../../lib/messages'
import { href, resolveRoute } from '../../lib/sites'

/** Página no encontrada, en el idioma del mercado de la ruta pedida. */
export default function NotFound() {
  const { market } = resolveRoute((usePathname() ?? '/').split('/').filter(Boolean))
  const text = messagesFor(market.locale)
  return <Notice title={text.notFound} text={text.notFoundText} action={{ label: text.backHome, url: href(market, '/') }} />
}
