import type { ReactNode } from 'react'
import type { PublicSite } from '../../../../../packages/contracts/content.ts'
import '../../styles/index.css'
import { apiUrl } from '../../lib/site'
import { messagesFor } from '../../lib/messages'
import type { Market } from '../../lib/site'
import { Icon } from '../ui/icon'
import { fontVariables } from './fonts'
import { Footer } from './footer/footer'
import { Header } from './header/header'

/** Documento completo del sitio: idioma, cabecera, contenido, pie y acceso directo a WhatsApp. */
export function SiteShell({
  site,
  market,
  children,
}: {
  site: PublicSite | null
  market: Market
  children: ReactNode
}) {
  const text = messagesFor(market.locale)
  const whatsapp = site?.contact.whatsapp
  return (
    <html lang={market.locale} className={fontVariables}>
      <body>
        <a className="skip-link" href="#content">
          {text.skip}
        </a>
        <Header site={site} text={text} />
        <main id="content">{children}</main>
        {site && <Footer site={site} text={text} apiUrl={apiUrl()} />}
        {whatsapp && (
          <a
            className="whatsapp-float"
            href={`https://wa.me/${whatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={text.whatsapp}
          >
            <span className="whatsapp-float__bubble">{text.whatsappHelp}</span>
            <span className="whatsapp-float__icon">
              <Icon name="whatsapp" />
            </span>
          </a>
        )}
      </body>
    </html>
  )
}
