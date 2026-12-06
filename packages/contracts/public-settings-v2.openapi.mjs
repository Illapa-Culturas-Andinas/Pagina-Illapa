import { navigationItems, navigationSubItems } from './public-catalog-v1.ts'
import { publicPathnameLength } from './public-pathname-v1.ts'
import { openapi } from './public-v1.openapi.mjs'
import { brandTones, footerColumnLimit, footerLinkLimit, headerModes, settingsPathPattern, socialNetworks, whatsappPattern } from './public-settings-v2.ts'

export function settingsImageOpenAPI(siteId) {
  const v1 = openapi.paths['/public/v1/image']
  const parameters = [siteId,
    { name: 'brand', in: 'query', required: true, schema: { type: 'string', const: 'favicon' } },
    ...v1.get.parameters.filter(({ name }) => name === 'variant' || name === 'generation')]
  const description = 'Follow the favicon URL from published site settings. Exactly one value per parameter. Errors have no body.'
  return {
    get: { operationId: 'getSettingsImageV2', summary: 'Get an approved favicon', description, parameters, responses: v1.get.responses },
    head: { operationId: 'headSettingsImageV2', summary: 'Inspect an approved favicon', description, parameters, responses: v1.head.responses },
  }
}

export function settingsOpenAPI({ array, object, ref }) {
  const text = { type: 'string' }
  const path = { type: 'string', maxLength: publicPathnameLength, pattern: settingsPathPattern.source }
  const url = { type: 'string', maxLength: 2000, pattern: '^https://', description: 'URL pública https sin credenciales, IP ni equipos locales.' }
  const required = ['kind', 'label']
  const child = ref('SettingsLink')
  const faviconURL = { type: 'string', pattern: '^/public/v2/settings/image\\?' }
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
      favicon: { oneOf: [object(['title', 'alt', 'urls'], {
        title: text, alt: text, urls: object(['original', 'card', 'hero'], { original: faviconURL, card: faviconURL, hero: faviconURL }),
      }), { type: 'null' }] },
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
