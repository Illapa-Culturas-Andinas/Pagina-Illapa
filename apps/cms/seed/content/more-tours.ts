import { guidesBlock } from './experiences.ts'
import type { ImageKey } from './images.ts'
import { line as text, t, type Localize, type SeedPage, type T } from './types.ts'
import type { Shared } from './shared.ts'

type Tour = {
  key: string
  category: 'cultural-tours' | 'trekking-tours' | 'packages'
  topics: string[]
  image: ImageKey
  gallery: ImageKey[]
  title: T
  slug: T
  excerpt: T
  overview: T
  days: number
  price: number
  altitude: string
  route: string
  places: string[]
  itinerary: { title: string | T; meals?: T; stay?: T; altitude?: string; images: ImageKey[] }[]
  stay: T
  /** Lo que incluye además de lo común a todos. */
  extra?: T
  questions: [question: T, answer: T][]
  map: { latitude: number; longitude: number; label: string }
}

const breakfast = t('Breakfast', 'Desayuno', 'Café da manhã')
const twoMeals = t('Breakfast, lunch', 'Desayuno, almuerzo', 'Café da manhã, almoço')
const fromLunch = t('Lunch, dinner', 'Almuerzo, cena', 'Almoço, jantar')
const allMeals = t('Breakfast, lunch, dinner', 'Desayuno, almuerzo, cena', 'Café da manhã, almoço, jantar')
const hotel = t('Hotel', 'Hotel', 'Hotel')
const camp = t('Camp', 'Campamento', 'Acampamento')
const freeDay = t('Free day in Lima', 'Día libre en Lima', 'Dia livre em Lima')
const homestay = t('Local family home', 'Casa de pobladores', 'Casa de moradores')

/** Tours que la empresa ya vende: precios, rutas y altitudes salen de su web actual. */
const tours: Tour[] = [
  {
    key: 'cusco-6',
    category: 'cultural-tours',
    topics: ['cultural', 'cusco', 'machu-picchu', 'sacred-valley', 'rainbow-mountain'],
    image: 'sacsayhuaman',
    gallery: ['sacsayhuaman', 'pisac', 'ollantaytambo', 'citadel', 'vinicunca', 'toritos'],
    title: t('Magical Cusco 6 Days', 'Cusco mágico 6 días', 'Cusco mágico 6 dias'),
    slug: t('cusco-6-days', 'cusco-6-dias', 'cusco-6-dias'),
    excerpt: t(
      'Cusco, the Sacred Valley, Machu Picchu, Rainbow Mountain and a craft workshop with a local artisan.',
      'Cusco, el Valle Sagrado, Machu Picchu, la Montaña de 7 Colores y un taller con un artesano local.',
      'Cusco, o Vale Sagrado, Machu Picchu, a Montanha Colorida e uma oficina com um artesão local.',
    ),
    overview: t(
      'Six days to see the essentials of Cusco without rushing: the city and its ruins, the Sacred Valley, Machu Picchu and Rainbow Mountain. It closes with a workshop where you paint your own Torito de Pucará.',
      'Seis días para conocer lo esencial de Cusco sin correr: la ciudad y sus ruinas, el Valle Sagrado, Machu Picchu y la Montaña de 7 Colores. Cierra con un taller donde pinta su propio Torito de Pucará.',
      'Seis dias para conhecer o essencial de Cusco sem pressa: a cidade e suas ruínas, o Vale Sagrado, Machu Picchu e a Montanha Colorida. Termina com uma oficina em que você pinta seu próprio Torito de Pucará.',
    ),
    days: 6,
    price: 810,
    altitude: '5,000 m',
    route: 'Cusco · Pisac · Ollantaytambo · Machu Picchu · Vinicunca',
    places: ['Sacsayhuamán', 'Pisac', 'Ollantaytambo', 'Machu Picchu', 'Vinicunca'],
    itinerary: [
      {
        title: 'Cusco – Sacsayhuamán – Qenqo – Tambomachay',
        stay: hotel,
        altitude: '3,400 m',
        images: ['sacsayhuaman'],
      },
      {
        title: 'Pisac – Ollantaytambo – Aguas Calientes',
        meals: twoMeals,
        stay: hotel,
        altitude: '2,792 m',
        images: ['pisac', 'ollantaytambo'],
      },
      { title: 'Machu Picchu – Cusco', meals: twoMeals, stay: hotel, altitude: '2,430 m', images: ['citadel'] },
      { title: 'Cusco – Vinicunca – Cusco', meals: twoMeals, stay: hotel, altitude: '5,000 m', images: ['vinicunca'] },
      { title: 'Cusco – Toritos de Pucará', meals: twoMeals, stay: hotel, altitude: '3,400 m', images: ['toritos'] },
      { title: 'Cusco – Lima', images: [] },
    ],
    stay: t('5 hotel nights', '5 noches de hotel', '5 noites de hotel'),
    extra: t('Toritos de Pucará workshop', 'Taller de Toritos de Pucará', 'Oficina de Toritos de Pucará'),
    questions: [
      [
        t('Are flights included?', '¿Incluye los vuelos?', 'Os voos estão incluídos?'),
        t(
          'No. The transfers between the airport and the hotel in Cusco are included.',
          'No. Sí se incluyen los traslados entre el aeropuerto y el hotel en Cusco.',
          'Não. Os traslados entre o aeroporto e o hotel em Cusco estão incluídos.',
        ),
      ],
      [
        t('What is the workshop like?', '¿Cómo es el taller?', 'Como é a oficina?'),
        t(
          'It takes half a day. A local artisan guides you, the materials are included and you take your piece home.',
          'Dura medio día. Lo guía un artesano local, los materiales están incluidos y se lleva su pieza a casa.',
          'Dura meio dia. Um artesão local orienta você, os materiais estão incluídos e você leva sua peça para casa.',
        ),
      ],
    ],
    map: { latitude: -13.5167, longitude: -71.9788, label: 'Cusco' },
  },
  {
    key: 'peru-12',
    category: 'packages',
    topics: [
      'cultural',
      'adventure',
      'cusco',
      'machu-picchu',
      'sacred-valley',
      'humantay',
      'rainbow-mountain',
      'paracas',
      'huacachina',
    ],
    image: 'huacachina',
    gallery: ['huacachina', 'lima', 'ballestas', 'citadel', 'humantay', 'maras', 'rainbow'],
    title: t('Treasures of Peru 12 Days', 'Tesoros del Perú 12 días', 'Tesouros do Peru 12 dias'),
    slug: t('peru-12-days', 'peru-12-dias', 'peru-12-dias'),
    excerpt: t(
      'From Lima and the desert of Huacachina to Machu Picchu, Humantay Lake and Rainbow Mountain.',
      'De Lima y el desierto de Huacachina a Machu Picchu, la Laguna Humantay y la Montaña de 7 Colores.',
      'De Lima e do deserto de Huacachina a Machu Picchu, à Lagoa Humantay e à Montanha Colorida.',
    ),
    overview: t(
      'Twelve days from the coast to the Andes: colonial Lima, the Ballestas Islands and the Huacachina dunes, then Cusco, the Sacred Valley, Machu Picchu, Humantay Lake, Maras, Moray and Rainbow Mountain. Two free days in Lima let you set your own pace.',
      'Doce días de la costa a los Andes: la Lima colonial, las Islas Ballestas y las dunas de Huacachina; luego Cusco, el Valle Sagrado, Machu Picchu, la Laguna Humantay, Maras, Moray y la Montaña de 7 Colores. Dos días libres en Lima le permiten ir a su ritmo.',
      'Doze dias da costa aos Andes: a Lima colonial, as Ilhas Ballestas e as dunas de Huacachina; depois Cusco, o Vale Sagrado, Machu Picchu, a Lagoa Humantay, Maras, Moray e a Montanha Colorida. Dois dias livres em Lima permitem seguir no seu ritmo.',
    ),
    days: 12,
    price: 1640,
    altitude: '5,030 m',
    route: 'Lima · Paracas · Huacachina · Cusco · Machu Picchu · Vinicunca',
    places: ['Lima', 'Islas Ballestas', 'Huacachina', 'Machu Picchu', 'Humantay', 'Maras & Moray', 'Vinicunca'],
    itinerary: [
      { title: 'Lima', stay: hotel, altitude: '150 m', images: [] },
      { title: 'Lima – City tour', stay: hotel, altitude: '150 m', images: ['lima'] },
      {
        title: 'Lima – Paracas – Islas Ballestas – Huacachina',
        meals: twoMeals,
        stay: hotel,
        altitude: '330 m',
        images: ['ballestas', 'huacachina'],
      },
      { title: freeDay, stay: hotel, altitude: '150 m', images: [] },
      { title: freeDay, stay: hotel, altitude: '150 m', images: [] },
      { title: 'Lima – Cusco', stay: hotel, altitude: '3,400 m', images: ['cusco'] },
      {
        title: 'Pisac – Ollantaytambo – Aguas Calientes',
        meals: t('Lunch', 'Almuerzo', 'Almoço'),
        stay: hotel,
        altitude: '2,950 m',
        images: ['ollantaytambo'],
      },
      { title: 'Machu Picchu – Cusco', stay: hotel, altitude: '2,430 m', images: ['citadel'] },
      { title: 'Cusco – Humantay – Cusco', meals: twoMeals, stay: hotel, altitude: '4,200 m', images: ['humantay'] },
      { title: 'Cusco – Maras – Moray – Cusco', stay: hotel, images: ['maras', 'moray'] },
      { title: 'Cusco – Vinicunca – Cusco', meals: twoMeals, stay: hotel, altitude: '5,030 m', images: ['rainbow'] },
      { title: 'Cusco – Lima', images: [] },
    ],
    stay: t('11 hotel nights', '11 noches de hotel', '11 noites de hotel'),
    questions: [
      [
        t('Are flights included?', '¿Incluye los vuelos?', 'Os voos estão incluídos?'),
        t(
          'No. Neither international flights nor the domestic ones between Lima and Cusco are included.',
          'No. No se incluyen los vuelos internacionales ni los nacionales entre Lima y Cusco.',
          'Não. Não estão incluídos os voos internacionais nem os nacionais entre Lima e Cusco.',
        ),
      ],
      [
        t('Is there free time?', '¿Hay tiempo libre?', 'Há tempo livre?'),
        t(
          'Yes: two free days in Lima, and the day you arrive in Cusco is for resting and acclimatizing.',
          'Sí: dos días libres en Lima, y el día de llegada a Cusco es para descansar y aclimatarse.',
          'Sim: dois dias livres em Lima, e o dia da chegada a Cusco é para descansar e se aclimatar.',
        ),
      ],
    ],
    map: { latitude: -13.5167, longitude: -71.9788, label: 'Cusco' },
  },
  {
    key: 'inca-trail-2',
    category: 'trekking-tours',
    topics: ['trekking', 'cusco', 'machu-picchu', 'inca-trail'],
    image: 'winaywayna',
    gallery: ['winaywayna', 'intiPunku', 'incaTrail', 'citadel'],
    title: t(
      '2 Day Inca Trail to Machu Picchu',
      'Camino Inca a Machu Picchu 2 días',
      'Trilha Inca a Machu Picchu 2 dias',
    ),
    slug: t('inca-trail-2-days', 'camino-inca-2-dias', 'trilha-inca-2-dias'),
    excerpt: t(
      'The short Inca Trail: from Km 104 to the Sun Gate, with a night in Aguas Calientes.',
      'El Camino Inca corto: del Km 104 a la Puerta del Sol, con una noche en Aguas Calientes.',
      'A Trilha Inca curta: do Km 104 à Porta do Sol, com uma noite em Aguas Calientes.',
    ),
    overview: t(
      'The train leaves you at Km 104, where the trail climbs past Chachabamba and Wiñaywayna to Inti Punku, the Sun Gate. You sleep in Aguas Calientes and visit the citadel with a guide the next day.',
      'El tren lo deja en el Km 104, donde el camino sube por Chachabamba y Wiñaywayna hasta Inti Punku, la Puerta del Sol. Duerme en Aguas Calientes y al día siguiente visita la ciudadela con guía.',
      'O trem deixa você no Km 104, onde a trilha sobe por Chachabamba e Wiñaywayna até Inti Punku, a Porta do Sol. Você dorme em Aguas Calientes e visita a cidadela com guia no dia seguinte.',
    ),
    days: 2,
    price: 670,
    altitude: '3,400 m',
    route: 'Cusco · Km 104 · Wiñaywayna · Inti Punku · Aguas Calientes · Machu Picchu',
    places: ['Chachabamba', 'Wiñaywayna', 'Inti Punku', 'Aguas Calientes', 'Machu Picchu'],
    itinerary: [
      {
        title: 'Cusco – Km 104 – Wiñaywayna – Aguas Calientes',
        meals: twoMeals,
        stay: hotel,
        altitude: '2,040 m',
        images: ['intiPunku'],
      },
      {
        title: 'Aguas Calientes – Machu Picchu – Ollantaytambo – Cusco',
        meals: breakfast,
        altitude: '2,430 m',
        images: ['citadel'],
      },
    ],
    stay: t('1 hotel night', '1 noche de hotel', '1 noite de hotel'),
    questions: [
      [
        t('How long is the walk?', '¿Cuánto se camina?', 'Quanto tempo de caminhada?'),
        t(
          'Between 6 and 7 hours on the first day. The second day is the guided visit to Machu Picchu.',
          'Entre 6 y 7 horas el primer día. El segundo día es la visita guiada a Machu Picchu.',
          'Entre 6 e 7 horas no primeiro dia. O segundo dia é a visita guiada a Machu Picchu.',
        ),
      ],
      [
        t('Where do we sleep?', '¿Dónde se duerme?', 'Onde dormimos?'),
        t(
          'In a hotel in Aguas Calientes, the town at the foot of Machu Picchu. There is no camping.',
          'En un hotel de Aguas Calientes, el pueblo al pie de Machu Picchu. No se acampa.',
          'Em um hotel de Aguas Calientes, o povoado aos pés de Machu Picchu. Não há acampamento.',
        ),
      ],
    ],
    map: { latitude: -13.1631, longitude: -72.545, label: 'Machu Picchu' },
  },
  {
    key: 'choquequirao-4',
    category: 'trekking-tours',
    topics: ['trekking', 'cusco', 'choquequirao'],
    image: 'choquequiraoRuins',
    gallery: ['choquequiraoRuins', 'choquequirao', 'rosaspata'],
    title: t('Choquequirao Trek 4 Days', 'Choquequirao Trek 4 días', 'Trilha Choquequirao 4 dias'),
    slug: t('choquequirao-4-days', 'choquequirao-4-dias', 'choquequirao-4-dias'),
    excerpt: t(
      'On foot across the Apurímac canyon to a great Inca city with few visitors.',
      'A pie por el cañón del Apurímac hasta una gran ciudad inca con pocos visitantes.',
      'A pé pelo cânion do Apurímac até uma grande cidade inca com poucos visitantes.',
    ),
    overview: t(
      'Four days from Capuliyoc down to the Apurímac river and up to Choquequirao, with time to explore its temples, terraces and main plaza. Muleteers walk with the group and you sleep in local homes.',
      'Cuatro días desde Capuliyoc hasta el río Apurímac y de ahí a Choquequirao, con tiempo para recorrer sus templos, andenes y plaza principal. Los arrieros acompañan al grupo y se duerme en casas de pobladores.',
      'Quatro dias de Capuliyoc até o rio Apurímac e dali a Choquequirao, com tempo para percorrer seus templos, terraços e a praça principal. Os arrieiros acompanham o grupo e dorme-se em casas de moradores.',
    ),
    days: 4,
    price: 670,
    altitude: '3,400 m',
    route: 'Cusco · Capuliyoc · Santa Rosa · Marampata · Choquequirao · Chiquisca',
    places: ['Saywite', 'Capuliyoc', 'Playa Rosalinas', 'Marampata', 'Choquequirao'],
    itinerary: [
      {
        title: 'Cusco – Capuliyoc – Santa Rosa',
        meals: fromLunch,
        stay: homestay,
        altitude: '2,000 m',
        images: [],
      },
      {
        title: 'Santa Rosa – Marampata – Choquequirao',
        meals: allMeals,
        stay: homestay,
        altitude: '3,100 m',
        images: ['choquequirao'],
      },
      {
        title: 'Marampata – Playa Rosalinas – Chiquisca',
        meals: allMeals,
        stay: homestay,
        altitude: '1,900 m',
        images: ['rosaspata'],
      },
      { title: 'Chiquisca – Capuliyoc – Cusco', meals: twoMeals, altitude: '2,900 m', images: [] },
    ],
    stay: t('3 nights in local homes', '3 noches en casas de pobladores', '3 noites em casas de moradores'),
    questions: [
      [
        t('Is it a hard trek?', '¿Es una caminata difícil?', 'É uma trilha difícil?'),
        t(
          'It is moderate, but the climbs and descents call for good physical condition. Acclimatize in Cusco first.',
          'Es moderada, pero las subidas y bajadas piden buena condición física. Aclimátese antes en Cusco.',
          'É moderada, mas as subidas e descidas pedem boa condição física. Aclimate-se antes em Cusco.',
        ),
      ],
      [
        t('Where do we sleep?', '¿Dónde se duerme?', 'Onde dormimos?'),
        t(
          'Three nights in the homes of local residents: Santa Rosa, Marampata and Chiquisca.',
          'Tres noches en casas de pobladores: Santa Rosa, Marampata y Chiquisca.',
          'Três noites em casas de moradores: Santa Rosa, Marampata e Chiquisca.',
        ),
      ],
    ],
    map: { latitude: -13.3928, longitude: -72.8736, label: 'Choquequirao' },
  },
  {
    key: 'ausangate-6',
    category: 'trekking-tours',
    topics: ['trekking', 'adventure', 'cusco', 'ausangate', 'rainbow-mountain'],
    image: 'ausangateTrek',
    gallery: ['ausangateTrek', 'ausangate', 'singrenacocha', 'redMountains', 'rainbow'],
    title: t(
      'Ausangate Trek & Rainbow Mountain 6 Days',
      'Ausangate y Montaña de 7 Colores 6 días',
      'Trilha Ausangate e Montanha Colorida 6 dias',
    ),
    slug: t(
      'ausangate-rainbow-mountain-6-days',
      'ausangate-montana-de-colores-6-dias',
      'ausangate-montanha-colorida-6-dias',
    ),
    excerpt: t(
      'Six days among glaciers and turquoise lakes, ending at Rainbow Mountain.',
      'Seis días entre glaciares y lagunas turquesas, con final en la Montaña de 7 Colores.',
      'Seis dias entre geleiras e lagoas turquesa, com final na Montanha Colorida.',
    ),
    overview: t(
      'A high-altitude trek around the Ausangate snow peak: lakes of many colors, Andean communities and passes at 4,900 m. Five nights in camp and a last day at Vinicunca and the Red Valley.',
      'Una caminata de altura alrededor del nevado Ausangate: lagunas de muchos colores, comunidades andinas y pasos a 4,900 m. Cinco noches de campamento y un último día en Vinicunca y el Valle Rojo.',
      'Uma caminhada de altitude ao redor do nevado Ausangate: lagoas de muitas cores, comunidades andinas e passos a 4.900 m. Cinco noites de acampamento e um último dia em Vinicunca e no Vale Vermelho.',
    ),
    days: 6,
    price: 650,
    altitude: '4,900 m',
    route: 'Cusco · Ocongate · Pacchanta · Jampa · Ausangate Cocha · Vinicunca',
    places: ['Singrenacocha', 'Pacchanta', 'Jampa', 'Ausangate Cocha', 'Vinicunca'],
    itinerary: [
      {
        title: 'Cusco – Urcos – Singrenacocha',
        meals: fromLunch,
        stay: camp,
        altitude: '4,350 m',
        images: ['singrenacocha'],
      },
      { title: 'Singrenacocha – Pacchanta', meals: allMeals, stay: camp, altitude: '4,200 m', images: [] },
      { title: 'Pacchanta – Jampa', meals: allMeals, stay: camp, altitude: '4,900 m', images: [] },
      { title: 'Jampa – Ausangate Cocha', meals: twoMeals, stay: camp, altitude: '4,650 m', images: ['ausangate'] },
      {
        title: 'Ausangate Cocha – Anantapata',
        meals: allMeals,
        stay: camp,
        altitude: '4,900 m',
        images: ['redMountains'],
      },
      { title: 'Anantapata – Vinicunca – Cusco', meals: twoMeals, images: ['rainbow'] },
    ],
    stay: t('5 camp nights', '5 noches de campamento', '5 noites de acampamento'),
    questions: [
      [
        t('How high does it go?', '¿A qué altura se llega?', 'A que altitude se chega?'),
        t(
          'Several passes reach 4,900 m and the camps are above 4,200 m. Spend some days in Cusco first to acclimatize.',
          'Varios pasos llegan a 4,900 m y los campamentos están sobre los 4,200 m. Pase antes unos días en Cusco para aclimatarse.',
          'Vários passos chegam a 4.900 m e os acampamentos ficam acima de 4.200 m. Passe antes alguns dias em Cusco para se aclimatar.',
        ),
      ],
      [
        t('Where do we sleep?', '¿Dónde se duerme?', 'Onde dormimos?'),
        t(
          'Five nights in camp, beside lakes and under the snow peaks.',
          'Cinco noches de campamento, junto a lagunas y al pie de los nevados.',
          'Cinco noites de acampamento, junto a lagoas e aos pés dos nevados.',
        ),
      ],
    ],
    map: { latitude: -13.7886, longitude: -71.2308, label: 'Ausangate' },
  },
]

export function moreTours(p: Localize, common: Shared): SeedPage[] {
  const { moderate, talk, contactBlock, whatsapp } = common
  return tours.map(tour => ({
    key: tour.key,
    template: 'tour',
    category: tour.category,
    topics: tour.topics,
    image: tour.image,
    title: p(tour.title),
    slug: p(tour.slug),
    excerpt: p(tour.excerpt),
    blocks: [
      {
        blockType: 'hero',
        image: tour.image,
        heading: p(tour.title),
        text: p(tour.excerpt),
        buttons: [{ label: talk, url: whatsapp }],
      },
      {
        blockType: 'tour-facts',
        days: tour.days,
        nights: tour.days - 1,
        priceFrom: tour.price,
        currency: 'USD',
        groupSize: p(t('Up to 12', 'Hasta 12', 'Até 12')),
        maxAltitude: tour.altitude,
        difficulty: moderate,
        route: tour.route,
      },
      { blockType: 'rich-text', heading: p(t('Overview', 'Resumen', 'Resumo')), body: [p(tour.overview)] },
      {
        blockType: 'list',
        kicker: p(t('Places', 'Lugares', 'Lugares')),
        heading: p(t('You will visit', 'Que visitará', 'Que você visitará')),
        items: tour.places.map(text),
      },
      {
        blockType: 'itinerary',
        heading: p(t('Detailed itinerary', 'Itinerario detallado', 'Itinerário detalhado')),
        days: tour.itinerary.map(({ title, meals, stay, altitude, images }) => ({
          title: typeof title === 'string' ? title : p(title),
          ...(meals && { meals: p(meals) }),
          ...(stay && { accommodation: p(stay) }),
          altitude,
          images,
        })),
      },
      {
        blockType: 'includes',
        heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: [
          tour.stay,
          t('Meals listed in the itinerary', 'Comidas indicadas en el itinerario', 'Refeições indicadas no itinerário'),
          t('Professional Spanish-speaking guide', 'Guía profesional en español', 'Guia profissional em espanhol'),
          t('Shared transportation', 'Transporte compartido', 'Transporte compartilhado'),
          t('Entrance tickets', 'Entradas a los atractivos', 'Ingressos para as atrações'),
          ...(tour.extra ? [tour.extra] : []),
        ].map(item => text(p(item))),
        excluded: [
          t('Drinks with meals', 'Bebidas con las comidas', 'Bebidas nas refeições'),
          t('Travel insurance', 'Seguro de viaje', 'Seguro de viagem'),
          t('Flights', 'Vuelos', 'Voos'),
          t('Tips (optional)', 'Propinas (opcionales)', 'Gorjetas (opcionais)'),
        ].map(item => text(p(item))),
      },
      {
        blockType: 'pricing',
        heading: p(t('Prices', 'Precios', 'Preços')),
        currency: 'USD',
        rows: [{ label: p(t('From 2 travelers', 'Desde 2 viajeros', 'A partir de 2 viajantes')), price: tour.price }],
        button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: whatsapp },
      },
      { blockType: 'gallery', images: tour.gallery },
      { blockType: 'map', zoom: 10, ...tour.map },
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: tour.questions.map(([question, answer]) => ({ question: p(question), answer: p(answer) })),
      },
      contactBlock,
      {
        blockType: 'page-cards',
        style: 'tours',
        heading: p(t('Related trips', 'Viajes relacionados', 'Viagens relacionadas')),
        pages: ['salkantay-4', 'cusco-7'],
      },
      guidesBlock(p),
    ],
  }))
}
