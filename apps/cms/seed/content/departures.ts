import { guidesBlock } from './experiences.ts'
import type { ImageKey } from './images.ts'
import { campaignsSlug } from './sections.ts'
import type { Shared } from './shared.ts'
import { line as text, t, type Localize, type SeedPage, type T } from './types.ts'

/**
 * Salidas con fecha fija: el programa que vende cada campaña. Su página es como la de un tour, con
 * la fecha ya puesta. Los datos salen de los programas de venta de la empresa.
 */
type Departure = {
  key: string
  image: ImageKey
  /** Sin año en la dirección: la misma página sirve para la salida del año siguiente. */
  slug: T
  title: T
  excerpt: T
  overview: T
  /** Primer día del viaje, para la tarjeta. */
  starts: string
  dates: T
  lastNight: T
}

export const departures: Departure[] = [
  {
    key: 'holy-week',
    image: 'citadelMist',
    slug: t('holy-week', 'semana-santa', 'semana-santa'),
    title: t('Holy Week in Peru 2027', 'Semana Santa en el Perú 2027', 'Semana Santa no Peru 2027'),
    excerpt: t(
      '10 days from the coast to Machu Picchu, March 25 to April 3, 2027, with flights included.',
      '10 días de la costa a Machu Picchu, del 25 de marzo al 3 de abril de 2027, con vuelos incluidos.',
      '10 dias da costa a Machu Picchu, de 25 de março a 3 de abril de 2027, com voos incluídos.',
    ),
    overview: t(
      'Spend Holy Week in Peru with everything arranged: Good Friday in Lima, the Ballestas Islands and the Huacachina oasis on Saturday, and arrival in Cusco on Easter Sunday. Then come the Sacred Valley, Machu Picchu, Humantay Lake and Rainbow Mountain.',
      'Pase la Semana Santa en el Perú con todo organizado: Viernes Santo en Lima, las Islas Ballestas y el oasis de Huacachina el sábado, y llegada a Cusco el Domingo de Pascua. Después vienen el Valle Sagrado, Machu Picchu, la Laguna Humantay y la Montaña de 7 Colores.',
      'Passe a Semana Santa no Peru com tudo organizado: Sexta-feira Santa em Lima, as Ilhas Ballestas e o oásis de Huacachina no sábado, e chegada a Cusco no Domingo de Páscoa. Depois vêm o Vale Sagrado, Machu Picchu, a Lagoa Humantay e a Montanha Colorida.',
    ),
    starts: '2027-03-25T12:00:00.000Z',
    dates: t(
      'March 25 to April 3, 2027',
      'Del 25 de marzo al 3 de abril de 2027',
      'De 25 de março a 3 de abril de 2027',
    ),
    lastNight: t('Hotel', 'Hotel', 'Hotel'),
  },
  {
    key: 'peru-july',
    image: 'rainbow',
    slug: t('treasures-of-peru-july', 'tesoros-del-peru-julio', 'tesouros-do-peru-julho'),
    title: t('Treasures of Peru: July 2027', 'Tesoros del Perú: julio 2027', 'Tesouros do Peru: julho de 2027'),
    excerpt: t(
      '10 days through Lima, Huacachina, Cusco and Machu Picchu, July 8 to 17, 2027, with flights included.',
      '10 días por Lima, Huacachina, Cusco y Machu Picchu, del 8 al 17 de julio de 2027, con vuelos incluidos.',
      '10 dias por Lima, Huacachina, Cusco e Machu Picchu, de 8 a 17 de julho de 2027, com voos incluídos.',
    ),
    overview: t(
      'Desert and mountains in a single trip, in the middle of the dry season in the Andes. You start in Lima, sail to the Ballestas Islands and see the dunes of Huacachina. From Cusco you visit the Sacred Valley, Machu Picchu, Humantay Lake and Rainbow Mountain.',
      'Desierto y montaña en un solo viaje, en plena temporada seca de los Andes. Empieza en Lima, navega hacia las Islas Ballestas y conoce las dunas de Huacachina. Desde Cusco visita el Valle Sagrado, Machu Picchu, la Laguna Humantay y la Montaña de 7 Colores.',
      'Deserto e montanha em uma só viagem, em plena estação seca dos Andes. Começa em Lima, navega até as Ilhas Ballestas e conhece as dunas de Huacachina. De Cusco você visita o Vale Sagrado, Machu Picchu, a Lagoa Humantay e a Montanha Colorida.',
    ),
    starts: '2027-07-08T12:00:00.000Z',
    dates: t('July 8 to 17, 2027', 'Del 8 al 17 de julio de 2027', 'De 8 a 17 de julho de 2027'),
    lastNight: t('Hotel in Lima or Cusco', 'Hotel en Lima o Cusco', 'Hotel em Lima ou Cusco'),
  },
]

export const length = { days: 10, nights: 9 }
export const priceFrom = 1999
export const route = 'Lima · Paracas · Huacachina · Cusco · Machu Picchu · Vinicunca'
export const departureUrl = (p: Localize, { slug }: Departure) => `/${p(campaignsSlug)}/${p(slug)}/`

const breakfast = t('Breakfast', 'Desayuno', 'Café da manhã')
const twoMeals = t('Breakfast, lunch', 'Desayuno, almuerzo', 'Café da manhã, almoço')
const lima = t('Hotel in Lima', 'Hotel en Lima', 'Hotel em Lima')
const cusco = t('Hotel in Cusco', 'Hotel en Cusco', 'Hotel em Cusco')

type Day = { title: T; description: T; meals?: T; stay?: T; altitude?: string; images: ImageKey[] }

/** Las dos salidas siguen el mismo programa; solo cambia dónde se pasa la última noche. */
const program = (lastNight: T): Day[] => [
  {
    title: t('Flight to Lima', 'Vuelo a Lima', 'Voo para Lima'),
    description: t(
      'Your trip begins with the international flight to Lima. Be at the airport 4 hours ahead to check in without rushing.',
      'El viaje empieza con el vuelo internacional a Lima. Preséntese en el aeropuerto con 4 horas de anticipación para hacer los trámites con calma.',
      'A viagem começa com o voo internacional para Lima. Chegue ao aeroporto com 4 horas de antecedência para fazer os trâmites com calma.',
    ),
    stay: lima,
    altitude: '100 m',
    images: [],
  },
  {
    title: t('Lima – City tour', 'Lima – City tour', 'Lima – City tour'),
    description: t(
      'About 4 hours through the historic center: the Plaza Mayor, the Cathedral and the San Francisco convent with its catacombs. Then modern Lima: Miraflores and the Parque del Amor, facing the Pacific.',
      'Unas 4 horas por el centro histórico: la Plaza Mayor, la Catedral y el convento de San Francisco con sus catacumbas. Luego, la Lima moderna: Miraflores y el Parque del Amor, frente al Pacífico.',
      'Cerca de 4 horas pelo centro histórico: a Plaza Mayor, a Catedral e o convento de São Francisco com suas catacumbas. Depois, a Lima moderna: Miraflores e o Parque del Amor, em frente ao Pacífico.',
    ),
    meals: breakfast,
    stay: lima,
    altitude: '150 m',
    images: ['lima'],
  },
  {
    title: t(
      'Lima – Paracas – Ballestas Islands – Huacachina',
      'Lima – Paracas – Islas Ballestas – Huacachina',
      'Lima – Paracas – Ilhas Ballestas – Huacachina',
    ),
    description: t(
      'You leave at about 4:00 a.m. for Paracas. A boat takes you to the Ballestas Islands, home to sea lions, Humboldt penguins and seabirds, passing the Candelabro geoglyph. Then comes the Huacachina oasis, among large dunes; the buggy and sandboarding are optional. You are back in Lima at night.',
      'La salida es hacia las 4:00 a. m. rumbo a Paracas. Una lancha lo lleva a las Islas Ballestas, con lobos marinos, pingüinos de Humboldt y aves marinas, y pasa frente al geoglifo El Candelabro. Después, el oasis de Huacachina, entre grandes dunas; el buggy y el sandboarding son opcionales. El retorno a Lima es por la noche.',
      'A saída é por volta das 4h rumo a Paracas. Uma lancha leva você às Ilhas Ballestas, com lobos-marinhos, pinguins-de-humboldt e aves marinhas, passando pelo geoglifo El Candelabro. Depois, o oásis de Huacachina, entre grandes dunas; o buggy e o sandboard são opcionais. O retorno a Lima é à noite.',
    ),
    meals: t('Boxed breakfast', 'Desayuno para llevar', 'Café da manhã para viagem'),
    stay: lima,
    altitude: '330 m',
    images: ['ballestas', 'huacachina'],
  },
  {
    title: t('Lima – Cusco', 'Lima – Cusco', 'Lima – Cusco'),
    description: t(
      'We take you to the airport for your flight to Cusco, and we are waiting for you on arrival. The rest of the day is free to acclimatize, visit a museum or walk through the historic center.',
      'Lo llevamos al aeropuerto para su vuelo a Cusco y lo esperamos a la llegada. El resto del día queda libre para aclimatarse, visitar un museo o caminar por el centro histórico.',
      'Levamos você ao aeroporto para o voo a Cusco e esperamos você na chegada. O resto do dia fica livre para se aclimatar, visitar um museu ou caminhar pelo centro histórico.',
    ),
    meals: breakfast,
    stay: cusco,
    altitude: '3,400 m',
    images: ['cuscoView'],
  },
  {
    title: t(
      'Sacred Valley: Pisac – Ollantaytambo – Aguas Calientes',
      'Valle Sagrado: Pisac – Ollantaytambo – Aguas Calientes',
      'Vale Sagrado: Pisac – Ollantaytambo – Aguas Calientes',
    ),
    description: t(
      'You visit the terraces of Pisac and its craft market, have lunch in the valley and continue to Ollantaytambo, whose streets keep their Inca layout. From there, the train to Aguas Calientes.',
      'Visita los andenes de Pisac y su mercado de artesanías, almuerza en el valle y sigue a Ollantaytambo, cuyas calles conservan el trazo inca. De ahí sale el tren a Aguas Calientes.',
      'Você visita os terraços de Pisac e seu mercado de artesanato, almoça no vale e segue para Ollantaytambo, cujas ruas conservam o traçado inca. De lá sai o trem para Aguas Calientes.',
    ),
    meals: twoMeals,
    stay: t('Hotel in Aguas Calientes', 'Hotel en Aguas Calientes', 'Hotel em Aguas Calientes'),
    altitude: '2,950 m',
    images: ['pisac', 'ollantaytambo'],
  },
  {
    title: t('Machu Picchu – Cusco', 'Machu Picchu – Cusco', 'Machu Picchu – Cusco'),
    description: t(
      'The bus takes you up to the citadel for a guided visit of its squares, temples, houses and terraces. Then you have free time in Aguas Calientes before the train to Ollantaytambo and the bus to Cusco.',
      'El bus lo sube a la ciudadela para una visita guiada por sus plazas, recintos, casas y andenes. Después tiene tiempo libre en Aguas Calientes, antes del tren a Ollantaytambo y el bus a Cusco.',
      'O ônibus sobe até a cidadela para uma visita guiada por suas praças, recintos, casas e terraços. Depois há tempo livre em Aguas Calientes, antes do trem para Ollantaytambo e do ônibus para Cusco.',
    ),
    meals: breakfast,
    stay: cusco,
    altitude: '2,400 m',
    images: ['citadel'],
  },
  {
    title: t('Cusco – Humantay Lake – Cusco', 'Cusco – Laguna Humantay – Cusco', 'Cusco – Lagoa Humantay – Cusco'),
    description: t(
      'We pick you up at about 4:00 a.m. The walk takes 3 to 4 hours, up and down, to a turquoise lake at the foot of the Humantay snow peak. After lunch you return to Cusco between 5:00 and 6:00 p.m.',
      'Lo recogemos hacia las 4:00 a. m. La caminata toma de 3 a 4 horas, entre subida y bajada, hasta una laguna turquesa al pie del nevado Humantay. Después del almuerzo vuelve a Cusco, entre las 5:00 y las 6:00 p. m.',
      'Buscamos você por volta das 4h. A caminhada leva de 3 a 4 horas, entre subida e descida, até uma lagoa turquesa aos pés do nevado Humantay. Depois do almoço você volta a Cusco, entre 17h e 18h.',
    ),
    meals: twoMeals,
    stay: cusco,
    altitude: '4,200 m',
    images: ['humantay'],
  },
  {
    title: t(
      'Cusco – Rainbow Mountain – Cusco',
      'Cusco – Montaña de 7 Colores – Cusco',
      'Cusco – Montanha Colorida – Cusco',
    ),
    description: t(
      'Another early start, at about 4:00 a.m. You walk for 2 to 3 hours, there and back, to see the colored slopes of Vinicunca. After lunch you return to Cusco between 4:00 and 5:00 p.m.',
      'Otra salida temprano, hacia las 4:00 a. m. Camina de 2 a 3 horas, entre ida y vuelta, para ver las laderas de colores de Vinicunca. Después del almuerzo vuelve a Cusco, entre las 4:00 y las 5:00 p. m.',
      'Outra saída cedo, por volta das 4h. Você caminha de 2 a 3 horas, entre ida e volta, para ver as encostas coloridas de Vinicunca. Depois do almoço volta a Cusco, entre 16h e 17h.',
    ),
    meals: twoMeals,
    stay: cusco,
    altitude: '5,020 m',
    images: ['vinicunca'],
  },
  {
    title: t('Free day in Cusco – Lima', 'Día libre en Cusco – Lima', 'Dia livre em Cusco – Lima'),
    description: t(
      'A free day. If you like, join the city tour to Sacsayhuamán, Qenqo, Puka Pukara and Tambomachay, optional and while places last. In the afternoon we take you to the airport for the flight to Lima.',
      'Día libre. Si lo desea, puede sumarse al city tour por Sacsayhuamán, Qenqo, Puka Pukara y Tambomachay, opcional y hasta agotar cupos. Por la tarde lo llevamos al aeropuerto para el vuelo a Lima.',
      'Dia livre. Se quiser, participe do city tour por Sacsayhuamán, Qenqo, Puka Pukara e Tambomachay, opcional e enquanto houver vagas. À tarde levamos você ao aeroporto para o voo a Lima.',
    ),
    meals: breakfast,
    stay: lastNight,
    altitude: '3,400 m',
    images: ['sacsayhuaman'],
  },
  {
    title: t('Flight home', 'Vuelo de regreso', 'Voo de volta'),
    description: t(
      'International flight home or to your next destination. Be at the airport 4 hours before departure.',
      'Vuelo internacional a casa o a su siguiente destino. Preséntese en el aeropuerto 4 horas antes de la salida.',
      'Voo internacional para casa ou para seu próximo destino. Chegue ao aeroporto 4 horas antes da partida.',
    ),
    images: [],
  },
]

const included = [
  t(
    'International and domestic flights, with an 8 kg backpack and a 10 kg carry-on',
    'Vuelos internacionales y nacionales, con mochila de 8 kg y equipaje de mano de 10 kg',
    'Voos internacionais e nacionais, com mochila de 8 kg e bagagem de mão de 10 kg',
  ),
  t(
    '9 nights in 3-star hotels with breakfast, in a double or triple room',
    '9 noches en hoteles de 3 estrellas con desayuno, en habitación doble, matrimonial o triple',
    '9 noites em hotéis de 3 estrelas com café da manhã, em quarto duplo, de casal ou triplo',
  ),
  t(
    'Private transfers between airport, station and hotel',
    'Traslados privados entre aeropuerto, estación y hotel',
    'Traslados privados entre aeroporto, estação e hotel',
  ),
  t(
    'Shared tours with a Spanish-speaking guide',
    'Tours compartidos con guía en español',
    'Passeios compartilhados com guia em espanhol',
  ),
  t(
    'Tourist train between Ollantaytambo and Aguas Calientes, round trip',
    'Tren turístico entre Ollantaytambo y Aguas Calientes, ida y vuelta',
    'Trem turístico entre Ollantaytambo e Aguas Calientes, ida e volta',
  ),
  t(
    'Machu Picchu ticket and the bus up and down',
    'Entrada a Machu Picchu y bus de subida y bajada',
    'Ingresso para Machu Picchu e ônibus de subida e descida',
  ),
  t(
    'Entrance tickets to the places in the program',
    'Entradas a los lugares del programa',
    'Ingressos para os lugares do programa',
  ),
  t('Meals listed in the itinerary', 'Comidas indicadas en el itinerario', 'Refeições indicadas no itinerário'),
]

const excluded = [
  t(
    'Meals not listed in the itinerary',
    'Comidas no mencionadas en el itinerario',
    'Refeições não indicadas no itinerário',
  ),
  t('Drinks', 'Bebidas', 'Bebidas'),
  t('Buggy and sandboarding in Huacachina', 'Buggy y sandboarding en Huacachina', 'Buggy e sandboard em Huacachina'),
  t('Travel and health insurance', 'Seguros de viaje y de salud', 'Seguros de viagem e de saúde'),
  t('Tips', 'Propinas', 'Gorjetas'),
]

const questions: [T, T][] = [
  [
    t('Can the price change?', '¿El precio puede cambiar?', 'O preço pode mudar?'),
    t(
      'Yes. It includes flights at the fare quoted when the program was prepared, so it is confirmed when you book. Hotels and Machu Picchu tickets depend on availability.',
      'Sí. Incluye los vuelos con la tarifa cotizada al preparar el programa, así que se confirma al reservar. Los hoteles y las entradas a Machu Picchu dependen de la disponibilidad.',
      'Sim. Inclui os voos com a tarifa cotada ao preparar o programa, por isso é confirmado na reserva. Os hotéis e os ingressos para Machu Picchu dependem da disponibilidade.',
    ),
  ],
  [
    t('How do I book and pay?', '¿Cómo se reserva y se paga?', 'Como se reserva e se paga?'),
    t(
      'You book with 30% and pay the remaining 70% one month before the trip. Installments are possible. You can pay by card through PayPal or WeTravel, or by transfer with Global66.',
      'Se reserva con el 30% y el 70% restante se paga un mes antes del viaje. Hay posibilidad de pagos fraccionados. Puede pagar con tarjeta por PayPal o WeTravel, o por transferencia con Global66.',
      'Reserva-se com 30% e os 70% restantes são pagos um mês antes da viagem. É possível parcelar. Você pode pagar com cartão pelo PayPal ou WeTravel, ou por transferência com Global66.',
    ),
  ],
  [
    t(
      'What if I need to change or cancel?',
      '¿Y si necesito cambiar o cancelar?',
      'E se eu precisar mudar ou cancelar?',
    ),
    t(
      'Tours can be rescheduled with enough notice, except Machu Picchu. Cancellations and no-shows are not refunded.',
      'Los tours se pueden reprogramar con la debida anticipación, excepto Machu Picchu. Las anulaciones y la no presentación no tienen devolución.',
      'Os passeios podem ser remarcados com a devida antecedência, exceto Machu Picchu. Cancelamentos e não comparecimento não têm reembolso.',
    ),
  ],
  [
    t('What passport do I need?', '¿Qué pasaporte necesito?', 'Que passaporte preciso?'),
    t(
      'One that is valid for at least 6 more months. Check with us or your consulate whether your nationality needs a visa.',
      'Uno con al menos 6 meses de vigencia. Consulte con nosotros o con el consulado si su nacionalidad necesita visa.',
      'Um com pelo menos 6 meses de validade. Consulte-nos ou o consulado para saber se sua nacionalidade precisa de visto.',
    ),
  ],
]

export const departurePages = (p: Localize, common: Shared): SeedPage[] =>
  departures.map(item => ({
    key: item.key,
    template: 'campaign',
    category: 'campaigns',
    topics: ['cusco', 'machu-picchu', 'sacred-valley', 'humantay', 'rainbow-mountain', 'paracas', 'huacachina'],
    image: item.image,
    title: p(item.title),
    slug: p(item.slug),
    excerpt: p(item.excerpt),
    blocks: [
      { blockType: 'hero', image: item.image, heading: p(item.title), text: p(item.excerpt), buttons: [] },
      {
        blockType: 'tour-facts',
        ...length,
        priceFrom,
        currency: 'USD',
        groupSize: p(t('Shared', 'Compartido', 'Compartilhado')),
        maxAltitude: '5,020 m',
        route,
      },
      { blockType: 'rich-text', heading: p(t('Overview', 'Resumen', 'Resumo')), body: [p(item.overview)] },
      {
        blockType: 'list',
        kicker: p(t('Places', 'Lugares', 'Lugares')),
        heading: p(t('You will visit', 'Que visitará', 'Que você visitará')),
        items: [
          'Lima',
          p(t('Ballestas Islands', 'Islas Ballestas', 'Ilhas Ballestas')),
          'Huacachina',
          'Pisac',
          'Ollantaytambo',
          'Machu Picchu',
          p(t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay')),
          p(t('Rainbow Mountain', 'Montaña de 7 Colores', 'Montanha Colorida')),
        ].map(text),
      },
      {
        blockType: 'itinerary',
        heading: p(t('Detailed itinerary', 'Itinerario detallado', 'Itinerário detalhado')),
        days: program(item.lastNight).map(({ title, description, meals, stay, altitude, images }) => ({
          title: p(title),
          description: p(description),
          ...(meals && { meals: p(meals) }),
          ...(stay && { accommodation: p(stay) }),
          altitude,
          images,
        })),
      },
      {
        blockType: 'includes',
        heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: included.map(value => text(p(value))),
        excluded: excluded.map(value => text(p(value))),
      },
      {
        blockType: 'pricing',
        heading: p(t('Price', 'Precio', 'Preço')),
        text: p(
          t(
            'Flights included. The fare is confirmed when you book.',
            'Vuelos incluidos. La tarifa se confirma al reservar.',
            'Voos incluídos. A tarifa é confirmada na reserva.',
          ),
        ),
        currency: 'USD',
        // En una salida fija, el concepto es la fecha: la web la muestra en lugar del calendario.
        rows: [
          {
            label: p(item.dates),
            price: priceFrom,
            note: p(
              t(
                'In a double or triple room',
                'En habitación doble, matrimonial o triple',
                'Em quarto duplo, de casal ou triplo',
              ),
            ),
          },
        ],
        button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: common.whatsapp },
      },
      {
        blockType: 'gallery',
        images: ['citadel', 'lima', 'ballestas', 'huacachina', 'ollantaytambo', 'humantay', 'rainbow'],
      },
      { blockType: 'map', zoom: 10, latitude: -13.5167, longitude: -71.9788, label: 'Cusco' },
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: questions.map(([question, answer]) => ({ question: p(question), answer: p(answer) })),
      },
      common.contactBlock,
      {
        blockType: 'page-cards',
        style: 'tours',
        heading: p(t('Other dates and trips', 'Otras fechas y viajes', 'Outras datas e viagens')),
        pages: [...departures.filter(other => other.key !== item.key).map(({ key }) => key), 'peru-12', 'cusco-7'],
      },
      guidesBlock(p),
    ],
  }))
