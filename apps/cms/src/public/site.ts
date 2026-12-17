import type { PublicSite, SiteLocale } from '../../../../packages/contracts/content.ts'
import { safeUrl } from '../catalog/shared/richText.ts'
import { image, link, links, list, str, type Context } from '../catalog/shared/values.ts'
import type { Site } from '../payload-types.ts'

type Market = Pick<Site, 'siteId' | 'locale' | 'name' | 'url'>

/** Proyección de un sitio al contrato público. `all` son todos los sitios: cada mercado enlaza a los demás. */
export function site(doc: Site, all: Market[] = [doc]): PublicSite {
  const context: Context = { locale: doc.locale }
  return {
    siteId: doc.siteId,
    name: doc.name,
    locale: doc.locale as SiteLocale,
    tagline: str(doc.tagline),
    logo: image(doc.logo, context, 'card'),
    menu: list(doc.menu).flatMap(item => {
      const main = link(item)
      if (!main) return []
      return [
        { ...main, children: links(item.children), image: image(item.image, context, 'card'), text: str(item.text) },
      ]
    }),
    secondaryMenu: links(doc.secondaryMenu),
    headerButton: link(doc.headerButton),
    footer: {
      about: str(doc.footerAbout),
      legal: str(doc.footerLegal),
      columns: list(doc.footerColumns).flatMap(column => {
        const title = str(column.title)
        return title ? [{ title, links: links(column.links) }] : []
      }),
    },
    contact: { email: str(doc.email), phone: str(doc.phone), whatsapp: str(doc.whatsapp), address: str(doc.address) },
    social: list(doc.social).flatMap(item => {
      const url = safeUrl(item.url)
      return item.network && url ? [{ network: item.network, url }] : []
    }),
    legalName: str(doc.legalName),
    taxId: str(doc.taxId),
    markets: all.flatMap(other =>
      str(other.siteId) && str(other.url)
        ? [{ siteId: other.siteId, locale: other.locale as SiteLocale, name: other.name, url: other.url }]
        : [],
    ),
  }
}
