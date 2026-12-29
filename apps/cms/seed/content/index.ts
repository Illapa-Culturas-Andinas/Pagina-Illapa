import type { SiteLocale } from '@platform/contracts/content'
import { experienceCategories, experienceHubs, experienceLabels } from './experiences.ts'
import { guidePages } from './guides.ts'
import { campaignsPage } from './campaigns.ts'
import { departurePages } from './departures.ts'
import { campaignsSlug, sections } from './sections.ts'
import { clusterPages } from './clusters.ts'
import { cusco as cuscoCluster } from './cusco.ts'
import { machuPicchu as machuPicchuCluster } from './machu-picchu.ts'
import { storyPages } from './stories.ts'
import { commentsBlock, vistadome as vistadomePage, whatToBring as whatToBringPage } from './blog.ts'
import { whatsappUrl } from './company.ts'
import { cuscoHub, sacsayhuaman } from './destinations.ts'
import { home as homePage } from './home.ts'
import { placeCategories, placeHubs } from './places.ts'
import { shared } from './shared.ts'
import { moreTours } from './more-tours.ts'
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
  const cusco = cuscoHub(p, common)
  const destinations = p(t('Destinations', 'Destinos', 'Destinos'))
  // Los temas no cambian la dirección de la página: la enlazan con sus destinos y experiencias.
  vistadome.topics = ['machu-picchu', 'cusco']
  whatToBring.topics = ['machu-picchu', 'inca-trail']
  cusco7.topics = ['cultural', 'adventure', 'cusco', 'machu-picchu', 'sacred-valley', 'rainbow-mountain']
  salkantay.topics = ['trekking', 'adventure', 'cusco', 'machu-picchu', 'salkantay', 'humantay']

  const experiences = p(t('Experiences', 'Experiencias', 'Experiências'))
  const peruTours = p(t('Peru tours', 'Tours en el Perú', 'Passeios no Peru'))
  const commitments = p(t('Responsible travel', 'Viaje responsable', 'Viagem responsável'))
  const guide = p(t('Travel guide', 'Guía de viaje', 'Guia de viagem'))
  // Un submenú admite 12 enlaces: Choquequirao queda en el listado de destinos.
  const [first, ...others] = placeCategories(p)
    .filter(({ key }) => key !== 'choquequirao')
    .map(({ key, title }) => ({ label: title, category: key }))
  const destinationLinks = [first, { label: cusco.title, category: 'cusco' }, ...others]
  const tours = moreTours(p, common),
    guides = guidePages(p, commentsBlock(p))
  // El menú de tours: primero las páginas que ayudan a elegir (cada grupo de temas y las campañas) y luego los tours.
  const campaigns = campaignsPage(p, common)
  const clusters = [machuPicchuCluster, cuscoCluster].map(content => clusterPages(p, common, content))
  const bestSellers = [
    ...clusters.map(cluster => cluster.tours),
    campaigns,
    cusco7,
    ...tours.slice(0, 2),
    salkantay,
  ].map(({ key, title }) => ({
    label: title,
    page: key,
  }))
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
        title: peruTours,
        slug: p(sections.tours),
        image: 'machuPicchu',
        description: p(
          t(
            'Cultural journeys and treks through Cusco and Peru, in small groups with local guides.',
            'Viajes culturales y caminatas por Cusco y el Perú, en grupos pequeños con guías locales.',
            'Viagens culturais e trilhas por Cusco e pelo Peru, em grupos pequenos com guias locais.',
          ),
        ),
      },
      // Las subcarpetas de tours de illapa.com. La experiencia de un tour sigue siendo un tema.
      {
        key: 'cultural-tours',
        title: p(t('Cultural tours', 'Tours culturales', 'Passeios culturais')),
        slug: p(t('cultural', 'culturales', 'cultural')),
        parent: 'tours',
        image: 'moray',
      },
      {
        key: 'trekking-tours',
        title: p(t('Trekking tours', 'Tours de trekking', 'Passeios de trekking')),
        slug: 'trekking',
        parent: 'tours',
        image: 'citadel',
      },
      {
        key: 'packages',
        title: p(t('Peru packages', 'Paquetes por el Perú', 'Pacotes pelo Peru')),
        slug: p(t('packages', 'paquetes', 'pacotes')),
        parent: 'tours',
        image: 'machuPicchu',
      },
      {
        key: 'destinations',
        title: destinations,
        slug: p(sections.destinations),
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
      ...placeCategories(p),
      {
        key: 'experiences',
        title: experiences,
        slug: p(sections.experiences),
        image: 'incaTrail',
        description: p(
          t(
            'Trekking, living culture and adventure: choose how you want to discover Peru.',
            'Trekking, cultura viva y aventura: elija cómo quiere descubrir el Perú.',
            'Trekking, cultura viva e aventura: escolha como quer descobrir o Peru.',
          ),
        ),
      },
      ...experienceCategories(p),
      {
        key: 'blog',
        title: guide,
        slug: p(sections.guide),
        image: 'moray',
        description: p(
          t(
            'Practical advice to plan your trip to Peru.',
            'Consejos prácticos para planificar su viaje al Perú.',
            'Dicas práticas para planejar sua viagem ao Peru.',
          ),
        ),
      },
      {
        key: 'campaigns',
        title: campaigns.title,
        slug: p(campaignsSlug),
        image: 'winaywayna',
        description: campaigns.excerpt,
      },
      {
        key: 'commitments',
        title: commitments,
        slug: p(sections.responsible),
        image: 'treesPlanting',
        description: p(
          t(
            'What we have done for the environment and the communities we work with.',
            'Lo que hemos hecho por el ambiente y por las comunidades con las que trabajamos.',
            'O que fizemos pelo meio ambiente e pelas comunidades com as quais trabalhamos.',
          ),
        ),
      },
    ],
    menu: [
      { label: destinations, category: 'destinations', children: destinationLinks },
      { label: experiences, category: 'experiences', children: experienceLabels(p) },
      {
        label: peruTours,
        category: 'tours',
        children: bestSellers,
        image: 'citadel',
        text: p(
          t(
            'Machu Picchu, the Sacred Valley and the high Andes, at your own pace.',
            'Machu Picchu, el Valle Sagrado y los Andes altos, a su ritmo.',
            'Machu Picchu, o Vale Sagrado e os altos Andes, no seu ritmo.',
          ),
        ),
      },
      { label: guide, category: 'blog' },
    ],
    secondaryMenu: [
      { label: commitments, category: 'commitments' },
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
      // Una columna por pilar: todas las páginas quedan a un clic de lo principal.
      columns: [
        { title: destinations, links: destinationLinks.slice(0, 5) },
        { title: experiences, links: experienceLabels(p) },
        { title: peruTours, links: bestSellers.slice(0, 5) },
        {
          title: guide,
          links: [
            ...guides.slice(0, 3).map(({ key, title }) => ({ label: title, page: key })),
            { label: commitments, category: 'commitments' },
          ],
        },
      ],
    },
    pages: [
      cusco7,
      salkantay,
      ...tours,
      vistadome,
      whatToBring,
      campaigns,
      ...departurePages(p, common),
      ...clusters.flatMap(cluster => [cluster.guide, cluster.tours]),
      ...guides,
      ...storyPages(p, commentsBlock(p)),
      sacsayhuaman(p, common),
      cusco,
      ...placeHubs(p, common),
      ...experienceHubs(p, common),
      home,
    ],
  }
}
