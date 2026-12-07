import type { Field } from 'payload'
import { contentTypes } from './content/fields'
import { navigationItems, navigationSubItems } from '../../../../packages/contracts/public-catalog-v1.ts'
import { brandTones, footerColumnLimit, footerLinkLimit, headerModes, socialNetworks } from '../../../../packages/contracts/public-settings-v2.ts'

const linkTypes = [
  { label: 'Página de este sitio', value: 'page' },
  { label: 'Categoría de este sitio', value: 'category' },
  { label: 'Enlace externo (https)', value: 'external' },
  { label: 'Agrupador sin enlace', value: 'group' },
]
const navigationLink = (allowsGroup: boolean): Field[] => [
  { name: 'label', label: 'Texto del enlace', type: 'text', required: true },
  { name: 'linkKind', label: 'Tipo de destino', type: 'select', options: allowsGroup ? linkTypes : linkTypes.slice(0, 3), custom: { illapaSettingsLinkPart: 'kind' } },
  { name: 'target', label: 'Destino publicado', type: 'relationship', relationTo: [...contentTypes, 'categories'], custom: { illapaSettingsLinkPart: 'target' } },
  { name: 'externalUrl', label: 'URL externa', type: 'text', custom: { illapaSettingsLinkPart: 'external' } },
  { name: 'hidden', label: 'Ocultar elemento', type: 'checkbox' },
]

const navigation = (name: 'mainNavigation' | 'footerNavigation', label: string, submenuTable: string): Field => ({
  name, label, type: 'array', maxRows: navigationItems, fields: [...navigationLink(true),
    { name: 'subItems', label: 'Submenú', type: 'array', maxRows: navigationSubItems, dbName: submenuTable, fields: navigationLink(false) }],
})

const image = (name: 'logo' | 'favicon', label: string): Field => ({
  name, label, type: 'relationship', relationTo: 'media', custom: { illapaMediaKind: 'image' },
  filterOptions: ({ data }) => ({ site: { equals: data?.site } }),
})
const optionLabels = {
  natural: 'Natural', neutral: 'Neutra', brand: 'Solo marca', 'brand-and-tagline': 'Marca y lema',
  facebook: 'Facebook', instagram: 'Instagram', youtube: 'YouTube', linkedin: 'LinkedIn', tiktok: 'TikTok', x: 'X',
}
const options = (values: readonly (keyof typeof optionLabels)[]) =>
  values.map(value => ({ value, label: optionLabels[value] }))

export const settingsFields = (): Field[] => [
  { name: 'title', label: 'Nombre de marca', type: 'text', required: true },
  { name: 'externalImageHosts', label: 'Dominios de imágenes externas', type: 'textarea', maxLength: 2000,
    admin: { description: 'Un dominio público exacto por línea, sin https:// ni comodines. Solo la configuración publicada autoriza imágenes externas. Antes de retirar un dominio, cambie o retire sus imágenes en las páginas publicadas: publicar la retirada bloquea inmediatamente esas páginas y sus listados hasta corregirlas.' } },
  { name: 'tagline', label: 'Lema', type: 'text' },
  image('logo', 'Logotipo'),
  image('favicon', 'Icono del sitio (favicon)'),
  { name: 'brandTone', label: 'Tono de marca', type: 'select', options: options(brandTones) },
  { name: 'headerMode', label: 'Contenido de la cabecera', type: 'select', options: options(headerModes) },
  { name: 'contactName', label: 'Nombre de contacto', type: 'text' },
  { name: 'contactEmail', label: 'Correo de contacto', type: 'text' },
  { name: 'contactPhone', label: 'Teléfono de contacto', type: 'text' },
  { name: 'contactWhatsapp', label: 'Número de WhatsApp', type: 'text', admin: { description: 'Use el formato internacional, por ejemplo +51900123456.' } },
  { name: 'contactAddress', label: 'Dirección de contacto', type: 'textarea' },
  { name: 'socialLinks', label: 'Redes sociales', type: 'array', maxRows: socialNetworks.length, dbName: 'settings_social', fields: [
    { name: 'network', label: 'Red social', type: 'select', required: true, options: options(socialNetworks) },
    { name: 'externalUrl', label: 'URL del perfil (https)', type: 'text', required: true },
  ] },
  navigation('mainNavigation', 'Navegación principal', 'settings_main_sub'),
  navigation('footerNavigation', 'Navegación del pie', 'settings_footer_sub'),
  { name: 'footerColumns', label: 'Columnas del pie', type: 'array', maxRows: footerColumnLimit, dbName: 'settings_footer_cols', fields: [
    { name: 'heading', label: 'Título de la columna', type: 'text', required: true },
    { name: 'links', label: 'Enlaces de la columna', type: 'array', maxRows: footerLinkLimit, dbName: 'settings_footer_links', fields: navigationLink(false) },
  ] },
  { name: 'seoTitle', label: 'Título SEO', type: 'text' },
  { name: 'seoDescription', label: 'Descripción SEO', type: 'textarea' },
  { name: 'indexIntent', label: 'Intención de indexación', type: 'select', options: ['unspecified', 'noindex'] },
]
