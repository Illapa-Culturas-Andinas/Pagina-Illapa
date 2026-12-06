import { contactEmailPattern, contactPhonePattern, type PublicSettingsV2 } from '../../../../../packages/contracts/public-settings-v2.ts'
import { translations } from '../../i18n'
import type { MarketSite } from '../../sites/types'
import { SiteMenu } from '../navigation/site-menu'

const networks = { facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn', tiktok: 'TikTok', x: 'X' }

export function SiteFooter({ site, settings }: { site: MarketSite; settings: PublicSettingsV2 }) {
  const { contact, footerColumns, footerNavigation, socialLinks } = settings
  if (!contact && !footerNavigation.length && !footerColumns.length && !socialLinks.length) return null
  const copy = translations[settings.locale]
  return <footer className="site-footer">
    <div className="site-footer__content">
      {footerNavigation.length > 0 && <nav aria-label={copy.navigation.footer}><SiteMenu items={footerNavigation} site={site} /></nav>}
      {footerColumns.map((column, index) => <section key={index}>
        <h2>{column.heading}</h2>
        <SiteMenu items={column.links} site={site} />
      </section>)}
      {contact && <address>
        {contact.name && <p>{contact.name}</p>}
        {contact.address && <p>{contact.address}</p>}
        {contact.email && <p>{contactEmailPattern.test(contact.email)
          ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : contact.email}</p>}
        {contact.phone && <p>{contactPhonePattern.test(contact.phone)
          ? <a href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>{contact.phone}</a> : contact.phone}</p>}
        {contact.whatsapp && <p><a href={`https://wa.me/${contact.whatsapp.slice(1)}`}>WhatsApp</a></p>}
      </address>}
      {socialLinks.length > 0 && <nav aria-label={copy.navigation.social}>
        <ul className="site-menu">{socialLinks.map(({ network, url }) => <li key={network}><a href={url}>{networks[network]}</a></li>)}</ul>
      </nav>}
    </div>
  </footer>
}
