import { navigationItems, navigationSubItems } from './public-catalog-v1.ts'
import { brandTones, footerColumnLimit, footerLinkLimit, headerModes, socialNetworks, whatsappPattern } from './public-settings-v2.ts'

export function settingsOpenAPI({ array, object, ref }) {
  const text = { type: 'string' }
  const path = { type: 'string', maxLength: 240, pattern: '^/(?:[a-z0-9][a-z0-9_.-]*/)*$' }
  const url = { type: 'string', maxLength: 2000, pattern: '^https://', description: 'URL pública https sin credenciales, IP ni equipos locales.' }
  const required = ['kind', 'label']
  const child = ref('SettingsLink')
  const children = array(child, navigationSubItems)
  const common = { label: text }
  const internal = { ...common, kind: { enum: ['page', 'category'] }, pathname: path }
  const external = { ...common, kind: { const: 'external' }, url }
  return {
    SettingsLink: { oneOf: [object([...required, 'pathname'], internal), object([...required, 'url'], external)] },
    SettingsItem: { oneOf: [
      object([...required, 'pathname'], { ...internal, children }),
      object([...required, 'url'], { ...external, children }),
      object([...required, 'children'], { ...common, kind: { const: 'group' }, children: { ...children, minItems: 1 } }),
    ] },
    PublicSettingsV2: object(['schemaVersion', 'siteId', 'title', 'locale', 'market', 'logo', 'favicon', 'socialLinks',
      'mainNavigation', 'footerNavigation', 'footerColumns'], {
      schemaVersion: { const: 2 }, siteId: text, title: text, tagline: text,
      locale: { enum: ['en', 'es', 'pt'] }, market: text,
      logo: { oneOf: [ref('PublicImage'), { type: 'null' }] },
      favicon: { oneOf: [ref('PublicImage'), { type: 'null' }] },
      brandTone: { enum: brandTones }, headerMode: { enum: headerModes },
      contact: object([], { name: text, email: text, phone: text, address: text, whatsapp: { type: 'string', pattern: whatsappPattern.source } }),
      seo: object([], { title: text, description: text, indexIntent: { enum: ['unspecified', 'noindex'] } }),
      socialLinks: array(object(['network', 'url'], { network: { enum: socialNetworks }, url }), socialNetworks.length),
      mainNavigation: array(ref('SettingsItem'), navigationItems),
      footerNavigation: array(ref('SettingsItem'), navigationItems),
      footerColumns: array(object(['heading', 'links'], { heading: text, links: array(child, footerLinkLimit) }), footerColumnLimit),
    }),
  }
}
