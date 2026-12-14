import type { SiteLocale } from '../../../../../packages/contracts/content.ts'

/**
 * Datos de la empresa para la que se siembra la demostración. Es el único lugar del
 * repositorio que la nombra: la plataforma no depende de ella.
 */
export const company = {
  legalName: 'Illapa Culturas Andinas',
  email: 'ventas@illapa.com',
  phone: '+51 944 714 563',
  whatsapp: '51944714563',
  address: 'Calle Turquezas E11, Cusco - Perú',
  social: [
    { network: 'facebook', url: 'https://www.facebook.com/illapaculturasandinas' },
    { network: 'instagram', url: 'https://www.instagram.com/illapaculturasandinas/' },
    { network: 'youtube', url: 'https://www.youtube.com/@illapaculturasandinas2262' },
    { network: 'tiktok', url: 'https://www.tiktok.com/@illapaculturasandinas' },
  ],
} as const

export const whatsappUrl = `https://wa.me/${company.whatsapp}`

/** Cada mercado es un despliegue propio de la web. Su dirección sale de la variable indicada; por defecto, la del entorno local. */
export const siteDefinitions: {
  siteId: string
  locale: SiteLocale
  name: string
  urlVariable: string
  localUrl: string
}[] = [
  {
    siteId: 'illapa-en',
    locale: 'en',
    name: 'Illapa · English',
    urlVariable: 'ILLAPA_WEB_URL_EN',
    localUrl: 'http://localhost:3000',
  },
  {
    siteId: 'illapa-es',
    locale: 'es',
    name: 'Illapa · Español',
    urlVariable: 'ILLAPA_WEB_URL_ES',
    localUrl: 'http://localhost:3003',
  },
  {
    siteId: 'illapa-pt',
    locale: 'pt',
    name: 'Illapa · Português',
    urlVariable: 'ILLAPA_WEB_URL_PT',
    localUrl: 'http://localhost:3004',
  },
]
