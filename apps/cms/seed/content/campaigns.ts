import { guidesBlock } from './experiences.ts'
import { placeUrl } from './places.ts'
import { campaignsSlug, sectionUrl, tourHubUrl } from './sections.ts'
import type { Shared } from './shared.ts'
import { t, type Localize, type SeedPage } from './types.ts'

/**
 * Campañas activas: las muestran la portada y su página. «Ver detalles» lleva a la página del
 * sitio que explica ese viaje: una selección de tours o un destino.
 */
export const campaignItems = (p: Localize, common: Shared) => [
  {
    image: 'citadel',
    badge: p(t('Offer', 'Oferta', 'Oferta')),
    name: p(t('Machu Picchu & Sacred Valley', 'Machu Picchu y Valle Sagrado', 'Machu Picchu e Vale Sagrado')),
    destinations: p(
      t(
        'Cusco · Sacred Valley · Machu Picchu',
        'Cusco · Valle Sagrado · Machu Picchu',
        'Cusco · Vale Sagrado · Machu Picchu',
      ),
    ),
    days: 5,
    nights: 4,
    departure: '2027-03-15T12:00:00.000Z',
    price: 890,
    currency: 'USD',
    modality: p(t('Group', 'Grupal', 'Em grupo')),
    availability: p(t('6 spots left', 'Quedan 6 cupos', 'Restam 6 vagas')),
    rating: 4.9,
    included: [
      { text: p(t('Hotels', 'Hoteles', 'Hotéis')) },
      { text: p(t('Train', 'Tren', 'Trem')) },
      { text: p(t('Guide', 'Guía', 'Guia')) },
      { text: p(t('Entrance fees', 'Entradas', 'Ingressos')) },
    ],
    primary: { label: p(t('Book now', 'Reservar', 'Reservar')), url: common.whatsapp },
    secondary: { label: p(t('View details', 'Ver detalles', 'Ver detalhes')), url: tourHubUrl(p, 'machu-picchu') },
  },
  {
    image: 'vinicunca',
    badge: p(t('Last spots', 'Últimos cupos', 'Últimas vagas')),
    name: p(t('Rainbow Mountain trek', 'Trekking a la Montaña de Colores', 'Trekking à Montanha Colorida')),
    destinations: p(t('Cusco · Vinicunca', 'Cusco · Vinicunca', 'Cusco · Vinicunca')),
    days: 3,
    nights: 2,
    departure: '2027-04-08T12:00:00.000Z',
    price: 420,
    currency: 'USD',
    modality: p(t('Private', 'Privado', 'Privado')),
    availability: p(t('2 spots left', 'Quedan 2 cupos', 'Restam 2 vagas')),
    rating: 4.8,
    included: [
      { text: p(t('Transport', 'Transporte', 'Transporte')) },
      { text: p(t('Meals', 'Comidas', 'Refeições')) },
      { text: p(t('Guide', 'Guía', 'Guia')) },
    ],
    primary: { label: p(t('Book now', 'Reservar', 'Reservar')), url: common.whatsapp },
    secondary: { label: p(t('View details', 'Ver detalles', 'Ver detalhes')), url: placeUrl(p, 'rainbow-mountain') },
  },
]

/**
 * Página de campañas: la dirección fija de las ofertas dentro del pilar de tours. Las campañas
 * cambian y ella se queda, así no se pierden los enlaces ni la posición al terminar una.
 */
export const campaignsPage = (p: Localize, common: Shared): SeedPage => ({
  key: 'campaigns',
  template: 'campaigns',
  // Los lugares de las campañas: de ahí salen solas las guías relacionadas.
  topics: ['machu-picchu', 'cusco', 'rainbow-mountain'],
  image: 'winaywayna',
  title: p(t('Peru tour deals', 'Ofertas de tours en el Perú', 'Ofertas de passeios no Peru')),
  slug: p(campaignsSlug),
  excerpt: p(
    t(
      'Active campaigns with a set departure date, price per person and limited spots.',
      'Campañas activas con fecha de salida, precio por persona y cupos limitados.',
      'Campanhas ativas com data de saída, preço por pessoa e vagas limitadas.',
    ),
  ),
  blocks: [
    {
      blockType: 'hero',
      image: 'winaywayna',
      heading: p(
        t(
          'Peru tour deals with fixed departures',
          'Ofertas de tours en el Perú con salida confirmada',
          'Ofertas de passeios no Peru com saída confirmada',
        ),
      ),
      text: p(
        t(
          'Choose a date, check what is included and book your spot.',
          'Elija una fecha, revise qué incluye y reserve su cupo.',
          'Escolha uma data, veja o que inclui e reserve sua vaga.',
        ),
      ),
      buttons: [],
    },
    {
      blockType: 'campaigns',
      kicker: p(t('Limited spots', 'Cupos limitados', 'Vagas limitadas')),
      heading: p(t('Active campaigns', 'Campañas activas', 'Campanhas ativas')),
      items: campaignItems(p, common),
    },
    {
      blockType: 'rich-text',
      kicker: p(t('In short', 'En breve', 'Em resumo')),
      heading: p(
        t(
          'Campaign or tour on your own dates?',
          '¿Campaña o tour en sus propias fechas?',
          'Campanha ou passeio nas suas próprias datas?',
        ),
      ),
      body: [
        p(
          t(
            'A campaign has its date, price and services already set: it suits you if you can travel on that day. If you need another date, choose one of our [Peru tours](tours) and tell us when you want to travel.',
            'Una campaña ya tiene fecha, precio y servicios definidos: le conviene si puede viajar ese día. Si necesita otra fecha, elija uno de nuestros [tours en el Perú](tours) y díganos cuándo quiere viajar.',
            'Uma campanha já tem data, preço e serviços definidos: é ideal se você pode viajar nesse dia. Se precisa de outra data, escolha um dos nossos [passeios no Peru](tours) e diga-nos quando quer viajar.',
          ),
        ),
        p(
          t(
            'Not sure where to go yet? Compare the [Machu Picchu tours](machu-picchu-tours) and the [tours from Cusco](cusco-tours).',
            '¿Aún no decide a dónde ir? Compare los [tours a Machu Picchu](machu-picchu-tours) y los [tours desde Cusco](cusco-tours).',
            'Ainda não decidiu para onde ir? Compare os [passeios a Machu Picchu](machu-picchu-tours) e os [passeios desde Cusco](cusco-tours).',
          ),
        ),
      ],
    },
    {
      blockType: 'page-cards',
      style: 'tours',
      layout: 'carousel',
      kicker: p(t('Peru tours', 'Tours en el Perú', 'Passeios no Peru')),
      heading: p(t('Travel on your own dates', 'Viaje en sus propias fechas', 'Viaje nas suas próprias datas')),
      pages: ['cusco-7', 'cusco-6', 'ausangate-6', 'inca-trail-2'],
      more: {
        label: p(t('View all tours', 'Ver todos los tours', 'Ver todos os passeios')),
        url: sectionUrl(p, 'tours'),
      },
    },
    guidesBlock(p),
    {
      blockType: 'page-cards',
      style: 'posts',
      layout: 'grid',
      kicker: p(t('Destinations', 'Destinos', 'Destinos')),
      heading: p(t('Places in these campaigns', 'Lugares de estas campañas', 'Lugares destas campanhas')),
      pages: ['machu-picchu', 'sacred-valley', 'cusco', 'rainbow-mountain'],
    },
    {
      blockType: 'faq',
      heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
      items: [
        {
          question: p(
            t('What does each campaign include?', '¿Qué incluye cada campaña?', 'O que cada campanha inclui?'),
          ),
          answer: p(
            t(
              'The services listed on its card. If you need something else, ask us before booking.',
              'Los servicios que aparecen en su tarjeta. Si necesita algo más, consúltenos antes de reservar.',
              'Os serviços que aparecem no cartão. Se precisar de algo mais, consulte-nos antes de reservar.',
            ),
          ),
        },
        {
          question: p(
            t(
              'What if the date does not suit me?',
              '¿Y si la fecha no me conviene?',
              'E se a data não for boa para mim?',
            ),
          ),
          answer: p(
            t(
              'Choose a tour on your own dates: you pick the day and the number of travelers on its page.',
              'Elija un tour en sus propias fechas: en su página se indican el día y la cantidad de viajeros.',
              'Escolha um passeio nas suas próprias datas: na página dele você indica o dia e o número de viajantes.',
            ),
          ),
        },
      ],
    },
  ],
})
