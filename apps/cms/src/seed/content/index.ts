import type { SiteLocale } from '../../../../../packages/contracts/content.ts'
import { vistadome as vistadomePage, whatToBring as whatToBringPage } from './blog.ts'
import { whatsappUrl } from './company.ts'
import { cuscoHub, sacsayhuaman } from './destinations.ts'
import { home as homePage } from './home.ts'
import { shared } from './shared.ts'
import { cusco7 as cusco7Page, salkantay as salkantayPage } from './tours.ts'
import { t, type SeedContent, type T } from './types.ts'

/**
 * Contenido inicial para demostrar la plataforma con las tres plantillas (portada, tour y
 * blog) en los tres mercados. Cada texto se escribe una vez por idioma; la estructura es la
 * misma porque la plantilla es la misma. Es contenido de ejemplo: lo sustituye el redactor.
 */
export { company, siteDefinitions } from './company.ts'
export { images, imageUrl, type ImageKey } from './images.ts'
export { templates } from './templates.ts'
export type { SeedBlock, SeedLink } from './types.ts'

export function contentFor(locale: SiteLocale): SeedContent {
  const p = (value: T) => value[locale]
  const common = shared(p)
  const cusco7 = cusco7Page(p, common)
  const salkantay = salkantayPage(p, common)
  const vistadome = vistadomePage(p, common)
  const whatToBring = whatToBringPage(p, common)
  const home = homePage(p, common)
  const destinations = p(t('Destinations', 'Destinos', 'Destinos'))
  // Los temas no cambian la dirección de la página: la enlazan sola desde su destino.
  for (const page of [cusco7, salkantay, vistadome, whatToBring]) page.topics = ['cusco']

  const cultural = p(t('Cultural tours', 'Tours culturales', 'Passeios culturais')),
    trekking = p(t('Trekking tours', 'Tours de trekking', 'Passeios de trekking'))
  const guide = p(t('Travel guide', 'Guía de viaje', 'Guia de viagem'))
  return {
    tagline: p(
      t(
        'Andean cultures, lived with those who keep them',
        'Culturas andinas, vividas con quienes las mantienen',
        'Culturas andinas, vividas com quem as mantém',
      ),
    ),
    categories: [
      {
        key: 'tours',
        title: p(t('Tours', 'Tours', 'Passeios')),
        slug: 'tours',
        image: 'machuPicchu',
        description: p(
          t(
            'Cultural journeys and treks through Cusco and Peru, in small groups with local guides.',
            'Viajes culturales y caminatas por Cusco y el Perú, en grupos pequeños con guías locales.',
            'Viagens culturais e trilhas por Cusco e pelo Peru, em grupos pequenos com guias locais.',
          ),
        ),
      },
      {
        key: 'cultural',
        title: cultural,
        slug: p(t('cultural', 'culturales', 'culturais')),
        parent: 'tours',
        image: 'moray',
      },
      { key: 'trekking', title: trekking, slug: 'trekking', parent: 'tours', image: 'citadel' },
      {
        key: 'destinations',
        title: destinations,
        slug: p(t('destinations', 'destinos', 'destinos')),
        image: 'machuPicchu',
        description: p(
          t(
            'The places we travel to, with what to see and how to visit each one.',
            'Los lugares a los que viajamos, con qué ver y cómo visitar cada uno.',
            'Os lugares para onde viajamos, com o que ver e como visitar cada um.',
          ),
        ),
      },
      { key: 'cusco', title: 'Cusco', slug: 'cusco', parent: 'destinations', image: 'cusco' },
      {
        key: 'blog',
        title: guide,
        slug: 'blog',
        image: 'blogTrain',
        description: p(
          t(
            'Practical advice to plan your trip to Peru.',
            'Consejos prácticos para planificar su viaje al Perú.',
            'Dicas práticas para planejar sua viagem ao Peru.',
          ),
        ),
      },
    ],
    menu: [
      {
        label: p(t('Tours', 'Tours', 'Passeios')),
        url: '/tours/',
        category: 'tours',
        children: [
          { label: cusco7.title, page: 'cusco-7' },
          { label: salkantay.title, page: 'salkantay-4' },
        ],
        image: 'citadel',
        text: p(
          t(
            'Machu Picchu, the Sacred Valley and the high Andes, at your own pace.',
            'Machu Picchu, el Valle Sagrado y los Andes altos, a su ritmo.',
            'Machu Picchu, o Vale Sagrado e os altos Andes, no seu ritmo.',
          ),
        ),
      },
      { label: destinations, url: '', category: 'destinations', children: [{ label: 'Cusco', category: 'cusco' }] },
      { label: cultural, url: '', category: 'cultural' },
      { label: trekking, url: '', category: 'trekking' },
      { label: guide, url: '', category: 'blog' },
    ],
    secondaryMenu: [
      { label: guide, category: 'blog' },
      { label: p(t('All tours', 'Todos los tours', 'Todos os passeios')), category: 'tours' },
      { label: p(t('Contact us', 'Contáctenos', 'Fale conosco')), url: whatsappUrl },
    ],
    headerButton: { label: p(t('Plan your trip', 'Planifique su viaje', 'Planeje sua viagem')), url: whatsappUrl },
    footer: {
      about: p(
        t(
          'We are a Cusco-based company with a presence in Lima, Puno and Arequipa, focused on serving every traveler well.',
          'Somos una empresa cusqueña con presencia en Lima, Puno y Arequipa, dedicada a atender bien a cada viajero.',
          'Somos uma empresa de Cusco com presença em Lima, Puno e Arequipa, dedicada a atender bem cada viajante.',
        ),
      ),
      legal: p(
        t(
          'ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. All rights reserved.',
          'ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. Todos los derechos reservados.',
          'ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. Todos os direitos reservados.',
        ),
      ),
      columns: [
        {
          title: p(t('Destinations', 'Destinos', 'Destinos')),
          links: [
            { label: cultural, category: 'cultural' },
            { label: trekking, category: 'trekking' },
          ],
        },
        {
          title: p(t('Useful information', 'Información útil', 'Informações úteis')),
          links: [
            { label: guide, category: 'blog' },
            { label: vistadome.title, page: 'vistadome' },
          ],
        },
      ],
    },
    pages: [cusco7, salkantay, vistadome, whatToBring, sacsayhuaman(p, common), cuscoHub(p, common), home],
  }
}
