import Link from 'next/link'
import type { PublicSite } from '@platform/contracts/content'
import type { Messages } from '../../../lib/messages'
import { hrefOf } from '../../../lib/site'
import { Action, externalProps } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { logoSizes, Picture } from '../../ui/picture'
import { LanguageLinks } from '../language-links'
import { SocialLinks } from '../social-links'
import './header.css'

/**
 * Cabecera del sitio: franja superior (correo, redes y enlaces secundarios) y una barra flotante
 * con el logotipo, el menú principal y las acciones, que queda fija al desplazarse.
 * En pantallas estrechas el menú es un panel nativo (popover) que abre el botón, sin JavaScript.
 */
export function Header({ site, text }: { site: PublicSite | null; text: Messages }) {
  const secondary = site?.secondaryMenu ?? []
  const whatsapp = site?.contact.whatsapp
  return (
    <header className="site-header">
      <div className="site-header__top">
        <div className="wrap">
          {site?.contact.email && (
            <a className="site-header__mail" href={`mailto:${site.contact.email}`}>
              <Icon name="mail" />
              {site.contact.email}
            </a>
          )}
          {site && <SocialLinks social={site.social} label={text.follow} />}
          <ul className="site-header__links">
            {secondary.map((item, index) => (
              <li key={index}>
                <a href={hrefOf(item.url)} {...externalProps(item.url)}>
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="site-header__bar">
        <div className="site-header__pill">
          <Link
            className="site-header__brand"
            href="/"
            prefetch={false}
            aria-label={`${site?.name ?? ''} · ${text.home}`}
          >
            {site?.logo ? (
              <Picture image={{ ...site.logo, alt: '' }} priority sizes={logoSizes} />
            ) : (
              <span>{site?.name ?? text.home}</span>
            )}
          </Link>
          <nav id="site-menu" className="site-nav" popover="auto" aria-label={text.menu}>
            <button
              className="site-nav__close"
              type="button"
              popoverTarget="site-menu"
              popoverTargetAction="hide"
              aria-label={text.closeMenu}
            >
              <Icon name="close" />
            </button>
            <div className="wrap">
              <ul className="site-nav__list">
                {(site?.menu ?? []).map((item, index) => (
                  <li key={index}>
                    <a href={hrefOf(item.url)} {...externalProps(item.url)}>
                      {item.label}
                      {item.children.length > 0 && <Icon name="chevron-down" />}
                    </a>
                    {/* Con imagen o texto, el submenú es un panel destacado; si no, una lista simple. */}
                    {item.children.length > 0 && (
                      <div className={`site-nav__panel${item.image || item.text ? ' site-nav__panel--mega' : ''}`}>
                        <ul>
                          {item.children.map((child, position) => (
                            <li key={position}>
                              <a href={hrefOf(child.url)} {...externalProps(child.url)}>
                                {child.label}
                              </a>
                            </li>
                          ))}
                        </ul>
                        {(item.image || item.text) && (
                          <div className="site-nav__promo">
                            {item.image && <Picture image={item.image} />}
                            {item.text && <p>{item.text}</p>}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {site && site.markets.length > 1 && (
                <LanguageLinks markets={site.markets} current={site.siteId} label={text.language} />
              )}
            </div>
          </nav>
          {site?.headerButton && <Action link={site.headerButton} className="site-header__action" />}
          {whatsapp && (
            <Action
              link={{ label: text.consult, url: `https://wa.me/${whatsapp}` }}
              variant="outline"
              className="site-header__consult"
            />
          )}
          <button className="site-header__toggle" type="button" popoverTarget="site-menu" aria-label={text.menu}>
            <Icon name="menu" />
          </button>
        </div>
      </div>
    </header>
  )
}
