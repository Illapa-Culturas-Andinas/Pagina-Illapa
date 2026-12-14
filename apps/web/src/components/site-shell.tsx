import { Bricolage_Grotesque, Instrument_Sans } from 'next/font/google'
import type { ReactNode } from 'react'
import type { PublicSite } from '../../../../packages/contracts/content.ts'
import { messagesFor } from '../lib/messages'
import { href, isExternal, markets, type Market } from '../lib/sites'
import { Picture } from './picture'

const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display', display: 'swap' })
const body = Instrument_Sans({ subsets: ['latin'], variable: '--font-body', display: 'swap' })

const external = (url: string) => isExternal(url) ? { target: '_blank', rel: 'noopener noreferrer' } : {}

function Header({ site, market }: { site: PublicSite | null; market: Market }) {
  const text = messagesFor(market.locale)
  return <header className="site-header">
    <div className="wrap site-header__bar">
      <a className="site-header__brand" href={href(market, '/')} aria-label={`${site?.name ?? 'Illapa'} · ${text.home}`}>
        {site?.logo ? <Picture image={{ ...site.logo, alt: '' }} priority /> : <span>Illapa</span>}
      </a>
      {/* Menú nativo: en pantallas estrechas es un popover que abre el botón; sin JavaScript. */}
      <button className="site-header__toggle" type="button" popoverTarget="site-menu" aria-label={text.menu}><span aria-hidden="true" /></button>
      <nav id="site-menu" className="site-nav" popover="auto" aria-label={text.menu}>
        <ul>{(site?.menu ?? []).map((item, index) => <li key={index}>
          <a href={href(market, item.url)} {...external(item.url)}>{item.label}</a>
          {/* Con imagen o texto, el submenú es un panel destacado (mega menú); si no, una lista simple. */}
          {item.children.length > 0 && <div className={`site-nav__panel${item.image || item.text ? ' site-nav__panel--mega' : ''}`}>
            <ul>{item.children.map((child, position) => <li key={position}><a href={href(market, child.url)} {...external(child.url)}>{child.label}</a></li>)}</ul>
            {(item.image || item.text) && <div className="site-nav__promo">{item.image && <Picture image={item.image} />}{item.text && <p>{item.text}</p>}</div>}
          </div>}
        </li>)}</ul>
        <ul className="site-nav__languages" aria-label={text.language}>{markets.map(other => <li key={other.siteId}>
          <a href={href(other, '/')} lang={other.locale} hrefLang={other.locale} {...(other.siteId === market.siteId ? { 'aria-current': 'true' as const } : {})}>{other.label}</a>
        </li>)}</ul>
      </nav>
    </div>
  </header>
}

function Footer({ site, market }: { site: PublicSite; market: Market }) {
  const text = messagesFor(market.locale)
  const { contact } = site
  return <footer className="site-footer">
    <div className="wrap site-footer__grid">
      <div>
        <p className="site-footer__name">{site.name.split(' · ')[0]} Culturas Andinas</p>
        {site.footer.about && <p>{site.footer.about}</p>}
      </div>
      {site.footer.columns.map((column, index) => <nav key={index} aria-label={column.title}>
        <h2>{column.title}</h2>
        <ul>{column.links.map((link, position) => <li key={position}><a href={href(market, link.url)} {...external(link.url)}>{link.label}</a></li>)}</ul>
      </nav>)}
      <div>
        <h2>{text.contact}</h2>
        <address>
          {contact.address && <span>{contact.address}</span>}
          {contact.phone && <a href={contact.whatsapp ? `https://wa.me/${contact.whatsapp}` : `tel:${contact.phone.replace(/\s/g, '')}`}>{contact.phone}</a>}
          {contact.email && <a href={`mailto:${contact.email}`}>{contact.email}</a>}
        </address>
        {site.social.length > 0 && <ul className="site-footer__social" aria-label={text.follow}>{site.social.map(item => <li key={item.network}>
          <a href={item.url} target="_blank" rel="noopener noreferrer">{item.network[0].toUpperCase() + item.network.slice(1)}</a>
        </li>)}</ul>}
      </div>
    </div>
    {site.footer.legal && <p className="wrap site-footer__legal">{site.footer.legal}</p>}
  </footer>
}

/** Documento completo de un mercado: idioma, cabecera, contenido y pie. */
export function SiteShell({ site, market, children }: { site: PublicSite | null; market: Market; children: ReactNode }) {
  return <html lang={market.locale} className={`${display.variable} ${body.variable}`}>
    <body>
      <a className="skip-link" href="#content">{messagesFor(market.locale).home} ↓</a>
      <Header site={site} market={market} />
      <main id="content">{children}</main>
      {site && <Footer site={site} market={market} />}
      {site?.contact.whatsapp && <a className="whatsapp" href={`https://wa.me/${site.contact.whatsapp}`} target="_blank" rel="noopener noreferrer">{messagesFor(market.locale).whatsapp}</a>}
    </body>
  </html>
}
