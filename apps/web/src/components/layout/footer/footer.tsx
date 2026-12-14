import type { PublicSite } from '../../../../../../packages/contracts/content.ts'
import type { Messages } from '../../../lib/messages'
import { InquiryForm } from '../../forms/inquiry-form'
import { externalProps } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import { SocialLinks } from '../social-links'
import './footer.css'

/** Pie del sitio: la empresa, sus columnas de enlaces, el contacto y un formulario breve. */
export function Footer({ site, text, apiUrl }: { site: PublicSite; text: Messages; apiUrl?: string }) {
  const { contact } = site
  const name = site.legalName ?? site.name
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__grid">
        <div className="site-footer__about">
          {site.logo ? <Picture image={{ ...site.logo, alt: name }} /> : <p className="site-footer__name">{name}</p>}
          {site.footer.about && <p>{site.footer.about}</p>}
        </div>

        {site.footer.columns.map((column, index) => (
          <nav key={index} aria-label={column.title}>
            <h2>{column.title}</h2>
            <ul className="site-footer__links">
              {column.links.map((link, position) => (
                <li key={position}>
                  <a href={link.url} {...externalProps(link.url)}>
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

        {apiUrl && (
          <div className="site-footer__form">
            <h2>{text.writeToUs}</h2>
            <InquiryForm apiUrl={apiUrl} siteId={site.siteId} whatsapp={contact.whatsapp} text={text} compact />
          </div>
        )}
      </div>

      <div className="wrap site-footer__bottom">
        <SocialLinks social={site.social} label={text.follow} />
        <p>
          © {new Date().getFullYear()} {name}. {site.footer.legal ?? text.rights}
        </p>
      </div>
    </footer>
  )
}
