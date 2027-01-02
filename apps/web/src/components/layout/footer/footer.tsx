import type { PublicSite } from '@platform/contracts/content'
import type { Messages } from '../../../lib/messages'
import { hrefOf } from '../../../lib/site'
import { externalProps } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { logoSizes, Picture } from '../../ui/picture'
import { MeasurementChoice } from '../measurement/measurement'
import { SocialLinks } from '../social-links'
import './footer.css'

/** Pie del sitio: la empresa, sus columnas de enlaces y el contacto. */
export function Footer({ site, text }: { site: PublicSite; text: Messages }) {
  const { contact } = site
  const name = site.legalName ?? site.name
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__grid">
        <div className="site-footer__about">
          {site.logo ? (
            <Picture image={{ ...site.logo, alt: name }} sizes={logoSizes} />
          ) : (
            <p className="site-footer__name">{name}</p>
          )}
          {site.footer.about && <p>{site.footer.about}</p>}
        </div>

        {site.footer.columns.map((column, index) => (
          <nav key={index} aria-label={column.title}>
            <h2>{column.title}</h2>
            <ul className="site-footer__links">
              {column.links.map((link, position) => (
                <li key={position}>
                  <a href={hrefOf(link.url)} {...externalProps(link.url)}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}

        <div>
          <h2>{text.contact}</h2>
          <address className="site-footer__contact">
            <strong>{name}</strong>
            {contact.phone && (
              <a
                href={
                  contact.whatsapp ? `https://wa.me/${contact.whatsapp}` : `tel:${contact.phone.replace(/\s/g, '')}`
                }
              >
                <Icon name={contact.whatsapp ? 'whatsapp' : 'phone'} />
                {contact.phone}
              </a>
            )}
            {contact.email && (
              <a href={`mailto:${contact.email}`}>
                <Icon name="mail" />
                {contact.email}
              </a>
            )}
            {contact.address && (
              <span>
                <Icon name="pin" />
                {contact.address}
              </span>
            )}
          </address>
        </div>
      </div>

      <div className="wrap site-footer__bottom">
        <SocialLinks social={site.social} label={text.follow} />
        <p>
          © {new Date().getFullYear()} {name}. {site.footer.legal ?? text.rights}
          {site.measurement && (
            <>
              {' '}
              <MeasurementChoice label={text.measurementTitle} />
            </>
          )}
        </p>
      </div>
    </footer>
  )
}
