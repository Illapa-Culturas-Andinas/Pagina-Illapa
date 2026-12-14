import type { ComponentType, SiteLocale } from '../../../../packages/contracts/content.ts'

/**
 * Contenido inicial, tomado de illapa.com, para demostrar la plataforma con las tres
 * plantillas (portada, tour y blog) en los tres mercados. Cada texto se escribe una vez
 * por idioma; la estructura es la misma porque la plantilla es la misma.
 */
type T = Record<SiteLocale, string>
const t = (en: string, es: string, pt: string): T => ({ en, es, pt })

/** Imágenes de illapa.com que la siembra descarga a la biblioteca de medios. */
const uploads = 'https://illapa.com/wp-content/uploads/'
export const images = {
  logo: ['2022/04/logo-illapa-colores.png', 'Illapa Culturas Andinas'],
  machuPicchu: ['2026/09/MachuPichuHome4.webp', 'Machu Picchu'],
  moray: ['2026/06/Moray-1.webp', 'Moray'],
  cusco: ['2026/05/Cusco.webp', 'Cusco'],
  qoricancha: ['2026/05/Qoricancha-Cusco.webp', 'Qoricancha, Cusco'],
  sacsayhuaman: ['2026/07/sacsaywaman2.webp', 'Sacsayhuamán'],
  pisac: ['2026/05/Ruinas-Pisac-1.webp', 'Pisac'],
  ollantaytambo: ['2026/06/Ollantaytambo-Fortaleza.webp', 'Ollantaytambo'],
  train: ['2026/05/Tren-a-Machu-Picchu-1.webp', 'PeruRail · Machu Picchu'],
  citadel: ['2026/05/Machu-Picchu2.webp', 'Machu Picchu'],
  maras: ['2026/06/Salineras-de-Maras.webp', 'Salineras de Maras'],
  vinicunca: ['2026/05/Vinicunca-1.webp', 'Vinicunca'],
  toritos: ['2026/07/Toritos.webp', 'Toritos de Pucará'],
  quality: ['2026/05/Quality-Control.webp', 'Illapa'],
  tailorMade: ['2026/05/TAILOR-MADE-TRIPS-1.webp', 'Illapa'],
  guides: ['2026/04/PASSIONATE-GUIDES-1.webp', 'Illapa'],
  community: ['2026/04/RESPECT-FOR-THE-COMMUNITY.webp', 'Illapa'],
  environment: ['2026/04/RESPECT-FOR-THE-ENVIRONMENT.webp', 'Illapa'],
  safeTravel: ['2026/04/safe-travel.webp', 'Safe Travels'],
  iso9001: ['2026/04/ISO-9001.webp', 'ISO 9001'],
  tourCert: ['2026/05/Logo-TourCert-1.webp', 'TourCert'],
  iata: ['2026/04/logo-IATA-1.webp', 'IATA'],
  blogTrain: ['2025/05/tren-a-Machu-Pichu.jpg', 'PeruRail'],
  blogExpedition: ['2025/05/vieja-en-tren.jpg', 'PeruRail Expedition'],
  blogVistadome: ['2025/05/Tren-Peru-Rail.jpg', 'PeruRail Vistadome'],
  advisor: ['2026/11/Jhosep.webp', 'Jhosep'],
} as const satisfies Record<string, readonly [string, string]>
export type ImageKey = keyof typeof images
export const imageUrl = (key: ImageKey) => uploads + images[key][0]

/** Cada mercado es un despliegue propio de la web. Su dirección sale de la variable indicada; por defecto, la del entorno local. */
export const siteDefinitions: { siteId: string; locale: SiteLocale; name: string; urlVariable: string; localUrl: string }[] = [
  { siteId: 'illapa-en', locale: 'en', name: 'Illapa · English', urlVariable: 'ILLAPA_WEB_URL_EN', localUrl: 'http://localhost:3000' },
  { siteId: 'illapa-es', locale: 'es', name: 'Illapa · Español', urlVariable: 'ILLAPA_WEB_URL_ES', localUrl: 'http://localhost:3003' },
  { siteId: 'illapa-pt', locale: 'pt', name: 'Illapa · Português', urlVariable: 'ILLAPA_WEB_URL_PT', localUrl: 'http://localhost:3004' },
]

/** Plantillas globales: qué componentes lleva cada tipo de página y en qué orden. */
export const templates: { key: string; name: string; description: string; slots: ComponentType[] }[] = [
  { key: 'home', name: 'Home', description: 'Página de inicio de cada sitio.',
    slots: ['hero', 'rich-text', 'stats', 'logos', 'page-cards', 'cta', 'features', 'features', 'testimonials', 'page-cards'] },
  { key: 'tour', name: 'Tour', description: 'Ficha de un tour: datos, itinerario, qué incluye, preguntas y contacto.',
    slots: ['hero', 'tour-facts', 'rich-text', 'list', 'itinerary', 'includes', 'pricing', 'gallery', 'map', 'faq', 'contact', 'page-cards'] },
  { key: 'blog', name: 'Blog', description: 'Artículo de la guía de viaje.',
    slots: ['hero', 'rich-text', 'image', 'rich-text', 'table', 'cta', 'page-cards'] },
]

/** Bloque de siembra: datos de un componente. `image`/`images` nombran imágenes; `pages`, claves de páginas. */
export type SeedBlock = { blockType: ComponentType; [field: string]: unknown }
export type SeedPage = {
  key: string; template: string; title: string; slug?: string; home?: boolean; category?: string
  excerpt: string; image: ImageKey; publishedAt?: string; blocks: SeedBlock[]
}
export type SeedContent = {
  tagline: string
  categories: { key: string; title: string; slug: string; parent?: string; description?: string; image?: ImageKey }[]
  menu: { label: string; url: string; children?: { label: string; page: string }[]; page?: string; category?: string; image?: ImageKey; text?: string }[]
  footer: { about: string; legal: string; columns: { title: string; links: { label: string; category?: string; page?: string }[] }[] }
  pages: SeedPage[]
}

const text = (value: string) => ({ text: value })
const whatsapp = 'https://wa.me/51944714563'

export function contentFor(locale: SiteLocale): SeedContent {
  const p = (value: T) => value[locale]
  const day = p(t('Day', 'Día', 'Dia'))
  const meals = { b: p(t('Breakfast', 'Desayuno', 'Café da manhã')), bl: p(t('Breakfast, lunch', 'Desayuno, almuerzo', 'Café da manhã, almoço')) }
  const hotel = 'Hotel'
  const moderate = p(t('Moderate', 'Moderada', 'Moderada'))
  const talk = p(t('Talk to an advisor', 'Hablar con un asesor', 'Falar com um consultor'))
  const contactBlock: SeedBlock = { blockType: 'contact', heading: p(t('Shall we talk?', '¿Conversamos?', 'Vamos conversar?')),
    text: p(t('Tell us your dates and group size. We answer within one business day.', 'Cuéntenos sus fechas y el tamaño del grupo. Respondemos en un día hábil.', 'Conte-nos suas datas e o tamanho do grupo. Respondemos em um dia útil.')),
    advisorName: 'Jhosep', advisorRole: p(t('Sales Specialist', 'Especialista en ventas', 'Especialista em vendas')), advisorImage: 'advisor' }

  const cusco7: SeedPage = {
    key: 'cusco-7', template: 'tour', category: 'cultural', image: 'moray',
    title: p(t('Cusco 7 Days Tour: Machu Picchu & Sacred Valley', 'Cusco 7 días: Machu Picchu y Valle Sagrado', 'Cusco 7 dias: Machu Picchu e Vale Sagrado')),
    slug: p(t('cusco-7-days', 'cusco-7-dias', 'cusco-7-dias')),
    excerpt: p(t('Cusco, the Sacred Valley, Machu Picchu, Maras, Moray and Rainbow Mountain in one cultural journey.', 'Cusco, el Valle Sagrado, Machu Picchu, Maras, Moray y la Montaña de Colores en un solo viaje cultural.', 'Cusco, o Vale Sagrado, Machu Picchu, Maras, Moray e a Montanha Colorida em uma só viagem cultural.')),
    blocks: [
      { blockType: 'hero', image: 'moray', heading: p(t('Cusco 7 Day Tour: Machu Picchu, Sacred Valley & Rainbow Mountain', 'Cusco en 7 días: Machu Picchu, Valle Sagrado y Montaña de Colores', 'Cusco em 7 dias: Machu Picchu, Vale Sagrado e Montanha Colorida')),
        text: p(t('Seven days through the heart of the Inca world, with local guides and small groups.', 'Siete días por el corazón del mundo inca, con guías locales y grupos pequeños.', 'Sete dias pelo coração do mundo inca, com guias locais e grupos pequenos.')),
        buttons: [{ label: talk, url: whatsapp }] },
      { blockType: 'tour-facts', days: 7, nights: 6, priceFrom: 900, currency: 'USD', groupSize: p(t('Up to 12', 'Hasta 12', 'Até 12')), maxAltitude: '4,200 m', difficulty: moderate,
        route: p(t('Cusco · Sacred Valley · Machu Picchu · Maras & Moray · Rainbow Mountain', 'Cusco · Valle Sagrado · Machu Picchu · Maras y Moray · Montaña de Colores', 'Cusco · Vale Sagrado · Machu Picchu · Maras e Moray · Montanha Colorida')) },
      { blockType: 'rich-text', heading: p(t('Overview', 'Resumen', 'Resumo')), body: [
        p(t('A seven-day cultural journey through Cusco and its surroundings: the landmarks of the Imperial City, the Pisac market, the Ollantaytambo fortress, the Maras salt mines, the circular terraces of Moray and the hike to Rainbow Mountain.',
          'Un viaje cultural de siete días por Cusco y sus alrededores: los monumentos de la Ciudad Imperial, el mercado de Pisac, la fortaleza de Ollantaytambo, las salineras de Maras, los andenes circulares de Moray y la caminata a la Montaña de Colores.',
          'Uma viagem cultural de sete dias por Cusco e arredores: os monumentos da Cidade Imperial, o mercado de Pisac, a fortaleza de Ollantaytambo, as salinas de Maras, os terraços circulares de Moray e a caminhada à Montanha Colorida.')),
        p(t('The trip ends with a Toritos de Pucará painting workshop with a local artisan.', 'El viaje termina con un taller de pintura de Toritos de Pucará con un artesano local.', 'A viagem termina com uma oficina de pintura de Toritos de Pucará com um artesão local.')),
      ] },
      { blockType: 'list', heading: p(t('Places you will visit', 'Lugares que visitará', 'Lugares que você visitará')),
        items: ['Cusco', p(t('Sacred Valley', 'Valle Sagrado', 'Vale Sagrado')), 'Machu Picchu', p(t('Maras and Moray', 'Maras y Moray', 'Maras e Moray')), p(t('Rainbow Mountain', 'Montaña de Colores', 'Montanha Colorida'))].map(text) },
      { blockType: 'itinerary', heading: p(t('Itinerary', 'Itinerario', 'Itinerário')), days: [
        { title: `${day} 1 · ${p(t('Arrival in Cusco', 'Llegada a Cusco', 'Chegada a Cusco'))}`, accommodation: hotel, altitude: '3,400 m', images: ['cusco', 'qoricancha'],
          description: p(t('Welcome to the Imperial City. Airport pickup and transfer to the hotel; free day to acclimatize.', 'Bienvenida a la Ciudad Imperial. Recojo en el aeropuerto y traslado al hotel; día libre para aclimatarse.', 'Boas-vindas à Cidade Imperial. Traslado do aeroporto ao hotel; dia livre para aclimatação.')) },
        { title: `${day} 2 · ${p(t('Cusco City Tour', 'City tour en Cusco', 'City tour em Cusco'))}`, meals: meals.b, accommodation: hotel, images: ['sacsayhuaman'],
          description: p(t('Cathedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará and Tambomachay.', 'Catedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará y Tambomachay.', 'Catedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará e Tambomachay.')) },
        { title: `${day} 3 · ${p(t('Sacred Valley of the Incas', 'Valle Sagrado de los Incas', 'Vale Sagrado dos Incas'))}`, meals: meals.bl, accommodation: hotel, altitude: '2,792 m', images: ['pisac', 'ollantaytambo', 'train'],
          description: p(t('Pisac terraces and textile market, lunch in Urubamba, Ollantaytambo and train to Aguas Calientes.', 'Andenes y mercado textil de Pisac, almuerzo en Urubamba, Ollantaytambo y tren a Aguas Calientes.', 'Terraços e mercado têxtil de Pisac, almoço em Urubamba, Ollantaytambo e trem para Aguas Calientes.')) },
        { title: `${day} 4 · Machu Picchu`, meals: meals.bl, accommodation: hotel, altitude: '2,430 m', images: ['citadel'],
          description: p(t('Bus to the entrance and a two-hour guided tour of the citadel. Train back to Ollantaytambo and transfer to Cusco.', 'Bus a la entrada y visita guiada de dos horas a la ciudadela. Tren de regreso a Ollantaytambo y traslado a Cusco.', 'Ônibus até a entrada e visita guiada de duas horas à cidadela. Trem de volta a Ollantaytambo e traslado a Cusco.')) },
        { title: `${day} 5 · ${p(t('Maras salt mines and Moray', 'Salineras de Maras y Moray', 'Salinas de Maras e Moray'))}`, meals: meals.bl, accommodation: hotel, altitude: '3,500 m', images: ['maras', 'moray'],
          description: p(t('About 4,500 salt ponds worked since Inca times, and the circular terraces of Moray.', 'Unas 4500 pozas de sal trabajadas desde tiempos incas y los andenes circulares de Moray.', 'Cerca de 4.500 poços de sal trabalhados desde os tempos incas e os terraços circulares de Moray.')) },
        { title: `${day} 6 · ${p(t('Rainbow Mountain hike', 'Caminata a la Montaña de Colores', 'Caminhada à Montanha Colorida'))}`, meals: meals.bl, accommodation: hotel, altitude: '4,100 m', images: ['vinicunca'],
          description: p(t('Early departure to Vinicunca, past snow peaks, alpacas and llamas. Return to Cusco.', 'Salida temprano hacia Vinicunca, entre nevados, alpacas y llamas. Regreso a Cusco.', 'Saída cedo para Vinicunca, entre picos nevados, alpacas e lhamas. Retorno a Cusco.')) },
        { title: `${day} 7 · ${p(t('Toritos workshop and departure', 'Taller de toritos y salida', 'Oficina de toritos e partida'))}`, meals: meals.bl, images: ['toritos'],
          description: p(t('Painting workshop with a local artisan. Transfer to the airport three hours before your flight.', 'Taller de pintura con un artesano local. Traslado al aeropuerto tres horas antes de su vuelo.', 'Oficina de pintura com um artesão local. Traslado ao aeroporto três horas antes do voo.')) },
      ] },
      { blockType: 'includes', heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: [t('6 nights of hotel accommodation', '6 noches de hotel', '6 noites de hotel'), t('Professional guide', 'Guía profesional', 'Guia profissional'), t('Shared transportation', 'Transporte compartido', 'Transporte compartilhado'), t('Entrance tickets', 'Entradas a los atractivos', 'Ingressos para as atrações'), t('Meals as per itinerary', 'Comidas según itinerario', 'Refeições conforme o itinerário'), t('Toritos de Pucará workshop', 'Taller de Toritos de Pucará', 'Oficina de Toritos de Pucará')].map(item => text(p(item))),
        excluded: [t('Travel insurance', 'Seguro de viaje', 'Seguro de viagem'), t('Beverages with meals', 'Bebidas en las comidas', 'Bebidas nas refeições'), t('Tips (optional)', 'Propinas (opcionales)', 'Gorjetas (opcionais)'), t('Domestic and international flights', 'Vuelos nacionales e internacionales', 'Voos nacionais e internacionais')].map(item => text(p(item))) },
      { blockType: 'pricing', heading: p(t('Prices', 'Precios', 'Preços')), currency: 'USD',
        text: p(t('Price per person, valid for bookings of at least two people.', 'Precio por persona, válido para reservas de al menos dos personas.', 'Preço por pessoa, válido para reservas de pelo menos duas pessoas.')),
        rows: [{ label: p(t('From 2 travelers', 'Desde 2 viajeros', 'A partir de 2 viajantes')), price: 900, note: p(t('Shared services', 'Servicios compartidos', 'Serviços compartilhados')) }],
        button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: whatsapp } },
      { blockType: 'gallery', heading: p(t('Places to visit', 'Lugares por visitar', 'Lugares para visitar')), images: ['cusco', 'qoricancha', 'sacsayhuaman', 'pisac', 'ollantaytambo', 'citadel', 'maras', 'vinicunca'] },
      { blockType: 'map', heading: p(t('Where it happens', 'Dónde ocurre', 'Onde acontece')), latitude: -13.5320, longitude: -71.9675, zoom: 9, label: 'Cusco' },
      { blockType: 'faq', heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')), items: [
        { question: p(t('How much does the tour cost?', '¿Cuánto cuesta el tour?', 'Quanto custa o passeio?')), answer: p(t('From USD 900 per person, based on two travelers.', 'Desde USD 900 por persona, en base a dos viajeros.', 'A partir de USD 900 por pessoa, com base em dois viajantes.')) },
        { question: p(t('Is Machu Picchu included?', '¿Está incluido Machu Picchu?', 'Machu Picchu está incluído?')), answer: p(t('Yes, on day 4, after a night in Aguas Calientes.', 'Sí, el día 4, tras una noche en Aguas Calientes.', 'Sim, no dia 4, após uma noite em Aguas Calientes.')) },
        { question: p(t('How hard is Rainbow Mountain?', '¿Qué tan exigente es la Montaña de Colores?', 'Quão exigente é a Montanha Colorida?')), answer: p(t('Moderate to challenging because of the altitude. Breakfast and lunch are included.', 'De moderada a exigente por la altitud. Incluye desayuno y almuerzo.', 'De moderada a exigente por causa da altitude. Inclui café da manhã e almoço.')) },
        { question: p(t('What should I bring?', '¿Qué debo llevar?', 'O que devo levar?')), answer: p(t('Passport, cash, sunscreen, hiking boots, a warm jacket and a rain jacket.', 'Pasaporte, efectivo, bloqueador solar, botas de caminata, abrigo y casaca impermeable.', 'Passaporte, dinheiro, protetor solar, botas de caminhada, agasalho e jaqueta impermeável.')) },
        { question: p(t('What is not included?', '¿Qué no está incluido?', 'O que não está incluído?')), answer: p(t('Flights, travel insurance, drinks and optional tips.', 'Vuelos, seguro de viaje, bebidas y propinas opcionales.', 'Voos, seguro de viagem, bebidas e gorjetas opcionais.')) },
      ] },
      contactBlock,
      { blockType: 'page-cards', style: 'tours', heading: p(t('Related trips', 'Viajes relacionados', 'Viagens relacionadas')), pages: ['salkantay-4'] },
    ],
  }

  const salkantay: SeedPage = {
    key: 'salkantay-4', template: 'tour', category: 'trekking', image: 'citadel',
    title: p(t('Salkantay Trek 4 Days to Machu Picchu', 'Salkantay 4 días a Machu Picchu', 'Trilha Salkantay 4 dias a Machu Picchu')),
    slug: p(t('salkantay-4-days', 'salkantay-4-dias', 'salkantay-4-dias')),
    excerpt: p(t('The classic alternative trek to Machu Picchu, under the Salkantay snow peak.', 'La ruta alternativa clásica a Machu Picchu, al pie del nevado Salkantay.', 'A rota alternativa clássica a Machu Picchu, aos pés do nevado Salkantay.')),
    blocks: [
      { blockType: 'hero', image: 'citadel', heading: p(t('Salkantay Trek to Machu Picchu in 4 days', 'Camino Salkantay a Machu Picchu en 4 días', 'Trilha Salkantay a Machu Picchu em 4 dias')),
        text: p(t('High passes, cloud forest and the citadel at sunrise.', 'Pasos de altura, bosque nuboso y la ciudadela al amanecer.', 'Passos de altitude, floresta nublada e a cidadela ao amanhecer.')), buttons: [{ label: talk, url: whatsapp }] },
      { blockType: 'tour-facts', days: 4, nights: 3, priceFrom: 530, currency: 'USD', groupSize: p(t('Up to 12', 'Hasta 12', 'Até 12')), maxAltitude: '4,630 m', difficulty: p(t('Challenging', 'Exigente', 'Exigente')),
        route: 'Cusco · Soraypampa · Hidroeléctrica · Aguas Calientes · Machu Picchu' },
      { blockType: 'rich-text', heading: p(t('Overview', 'Resumen', 'Resumo')), body: [p(t(
        'Four days on foot from Soraypampa to Machu Picchu, with one hotel night and two nights in camp.',
        'Cuatro días a pie desde Soraypampa hasta Machu Picchu, con una noche de hotel y dos de campamento.',
        'Quatro dias a pé de Soraypampa a Machu Picchu, com uma noite de hotel e duas de acampamento.'))] },
      { blockType: 'list', heading: p(t('Places you will visit', 'Lugares que visitará', 'Lugares que você visitará')), items: ['Soraypampa', p(t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay')), p(t('Salkantay Pass', 'Abra Salkantay', 'Passo Salkantay')), 'Aguas Calientes', 'Machu Picchu'].map(text) },
      { blockType: 'itinerary', heading: p(t('Itinerary', 'Itinerario', 'Itinerário')), days: [
        { title: `${day} 1 · Cusco – Soraypampa – ${p(t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay'))}`, meals: meals.bl, accommodation: p(t('Camp', 'Campamento', 'Acampamento')), altitude: '4,200 m', images: [] },
        { title: `${day} 2 · ${p(t('Salkantay Pass', 'Abra Salkantay', 'Passo Salkantay'))} – Chaullay`, meals: meals.bl, accommodation: p(t('Camp', 'Campamento', 'Acampamento')), altitude: '4,630 m', images: [] },
        { title: `${day} 3 · Chaullay – Hidroeléctrica – Aguas Calientes`, meals: meals.bl, accommodation: hotel, altitude: '2,040 m', images: ['train'] },
        { title: `${day} 4 · Machu Picchu – Cusco`, meals: meals.b, altitude: '2,430 m', images: ['citadel'] },
      ] },
      { blockType: 'includes', heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: [t('1 hotel night and 2 camp nights', '1 noche de hotel y 2 de campamento', '1 noite de hotel e 2 de acampamento'), t('Professional guide', 'Guía profesional', 'Guia profissional'), t('Transportation', 'Transporte', 'Transporte'), t('Machu Picchu ticket', 'Entrada a Machu Picchu', 'Ingresso para Machu Picchu')].map(item => text(p(item))),
        excluded: [t('Sleeping bag', 'Bolsa de dormir', 'Saco de dormir'), t('Travel insurance', 'Seguro de viaje', 'Seguro de viagem'), t('Tips (optional)', 'Propinas (opcionales)', 'Gorjetas (opcionais)')].map(item => text(p(item))) },
      { blockType: 'pricing', heading: p(t('Prices', 'Precios', 'Preços')), currency: 'USD',
        rows: [{ label: p(t('From 2 travelers', 'Desde 2 viajeros', 'A partir de 2 viajantes')), price: 530 }], button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: whatsapp } },
      { blockType: 'gallery', images: ['citadel', 'train', 'vinicunca'] },
      { blockType: 'map', latitude: -13.1631, longitude: -72.5450, zoom: 10, label: 'Machu Picchu' },
      { blockType: 'faq', heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')), items: [
        { question: p(t('Do I need previous trekking experience?', '¿Necesito experiencia previa en trekking?', 'Preciso de experiência prévia em trekking?')), answer: p(t('Good physical condition and two days of acclimatization in Cusco are enough.', 'Basta buena condición física y dos días de aclimatación en Cusco.', 'Basta boa condição física e dois dias de aclimatação em Cusco.')) },
        { question: p(t('When is the best season?', '¿Cuál es la mejor temporada?', 'Qual é a melhor temporada?')), answer: p(t('From April to October, the dry season.', 'De abril a octubre, la temporada seca.', 'De abril a outubro, a estação seca.')) },
        { question: p(t('How cold does it get?', '¿Cuánto frío hace?', 'Quão frio fica?')), answer: p(t('Below freezing on the first night; bring a warm sleeping bag.', 'Bajo cero la primera noche; lleve una bolsa de dormir abrigada.', 'Abaixo de zero na primeira noite; leve um saco de dormir quente.')) },
      ] },
      contactBlock,
      { blockType: 'page-cards', style: 'tours', heading: p(t('Related trips', 'Viajes relacionados', 'Viagens relacionadas')), pages: ['cusco-7'] },
    ],
  }

  const vistadome: SeedPage = {
    key: 'vistadome', template: 'blog', category: 'blog', image: 'blogTrain', publishedAt: '2025-05-30',
    title: p(t('Vistadome or Expedition: Which Is the Best Option to Reach Machu Picchu?', 'Vistadome o Expedition: ¿cuál es la mejor opción para llegar a Machu Picchu?', 'Vistadome ou Expedition: qual é a melhor opção para chegar a Machu Picchu?')),
    slug: p(t('vistadome-or-expedition', 'vistadome-o-expedition', 'vistadome-ou-expedition')),
    excerpt: p(t('Two PeruRail trains connect Cusco with Aguas Calientes. The choice changes the experience.', 'Dos trenes de PeruRail unen Cusco con Aguas Calientes. La elección cambia la experiencia.', 'Dois trens da PeruRail ligam Cusco a Aguas Calientes. A escolha muda a experiência.')),
    blocks: [
      { blockType: 'hero', image: 'blogTrain', heading: p(t('Vistadome or Expedition: which train to Machu Picchu?', 'Vistadome o Expedition: ¿qué tren a Machu Picchu?', 'Vistadome ou Expedition: qual trem para Machu Picchu?')), buttons: [] },
      { blockType: 'rich-text', body: [
        p(t("PeruRail's Vistadome and Expedition trains connect Cusco (or the Sacred Valley) with Aguas Calientes. Both arrive at the same place; what changes is the journey.",
          'Los trenes Vistadome y Expedition de PeruRail unen Cusco (o el Valle Sagrado) con Aguas Calientes. Ambos llegan al mismo lugar; lo que cambia es el viaje.',
          'Os trens Vistadome e Expedition da PeruRail ligam Cusco (ou o Vale Sagrado) a Aguas Calientes. Ambos chegam ao mesmo lugar; o que muda é a viagem.')),
        { heading: p(t('Expedition: the affordable option', 'Expedition: la opción económica', 'Expedition: a opção econômica')) },
        p(t('The most economical PeruRail train, with face-to-face seating, a snack and a drink. One way from about 60 to 80 USD.',
          'El tren más económico de PeruRail, con asientos enfrentados, un snack y una bebida. Ida desde unos 60 a 80 USD.',
          'O trem mais econômico da PeruRail, com assentos frente a frente, um lanche e uma bebida. Ida a partir de cerca de 60 a 80 USD.')),
        { list: [t('Panoramic windows, smaller than Vistadome', 'Ventanas panorámicas, más pequeñas que las del Vistadome', 'Janelas panorâmicas, menores que as do Vistadome'), t('Shared tables', 'Mesas compartidas', 'Mesas compartilhadas'), t('Casual atmosphere', 'Ambiente informal', 'Ambiente informal')].map(p) },
      ] },
      { blockType: 'image', image: 'blogExpedition', caption: 'PeruRail Expedition' },
      { blockType: 'rich-text', body: [
        { heading: p(t('Vistadome: comfort with a panoramic view', 'Vistadome: comodidad con vista panorámica', 'Vistadome: conforto com vista panorâmica')) },
        p(t('Windows on the ceiling and sides open the view to the Urubamba River and the cloud forest. On board: traditional dance, an alpaca fashion show and gourmet snacks. One way from about 90 to 120 USD.',
          'Ventanas en el techo y los lados abren la vista al río Urubamba y al bosque nuboso. A bordo: danza tradicional, desfile de prendas de alpaca y snacks gourmet. Ida desde unos 90 a 120 USD.',
          'Janelas no teto e nas laterais abrem a vista para o rio Urubamba e a floresta nublada. A bordo: dança tradicional, desfile de peças de alpaca e lanches gourmet. Ida a partir de cerca de 90 a 120 USD.')),
        { list: [t('Extra-large windows, including the ceiling', 'Ventanas extragrandes, también en el techo', 'Janelas extragrandes, também no teto'), t('Every seat faces the scenery', 'Todos los asientos miran al paisaje', 'Todos os assentos voltados para a paisagem'), t('Gourmet snack and live show', 'Snack gourmet y espectáculo en vivo', 'Lanche gourmet e show ao vivo')].map(p) },
      ] },
      { blockType: 'table', heading: p(t('Side by side', 'Frente a frente', 'Lado a lado')), caption: p(t('Expedition and Vistadome compared', 'Comparación entre Expedition y Vistadome', 'Comparação entre Expedition e Vistadome')),
        columns: [p(t('Feature', 'Característica', 'Característica')), 'Expedition', 'Vistadome'].map(text),
        rows: [
          [t('Windows', 'Ventanas', 'Janelas'), t('Panoramic', 'Panorámicas', 'Panorâmicas'), t('Extra-large, also on the ceiling', 'Extragrandes, también en el techo', 'Extragrandes, também no teto')],
          [t('Seats', 'Asientos', 'Assentos'), t('Face to face, shared table', 'Enfrentados, con mesa compartida', 'Frente a frente, com mesa compartilhada'), t('Facing the scenery', 'Orientados al paisaje', 'Voltados para a paisagem')],
          [t('On board', 'A bordo', 'A bordo'), t('Snack and drink', 'Snack y bebida', 'Lanche e bebida'), t('Gourmet snack and live show', 'Snack gourmet y espectáculo en vivo', 'Lanche gourmet e show ao vivo')],
          [t('One way, approx.', 'Ida, aprox.', 'Ida, aprox.'), t('60–80 USD', '60–80 USD', '60–80 USD'), t('90–120 USD', '90–120 USD', '90–120 USD')],
        ].map(cells => ({ cells: cells.map(p).join('\n') })) },
      { blockType: 'cta', heading: p(t('Train tickets are included in our Machu Picchu tours', 'Los boletos de tren están incluidos en nuestros tours a Machu Picchu', 'As passagens de trem estão incluídas em nossos passeios a Machu Picchu')),
        button: { label: talk, url: whatsapp } },
      { blockType: 'page-cards', style: 'posts', heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')), pages: ['what-to-bring'] },
    ],
  }

  const whatToBring: SeedPage = {
    key: 'what-to-bring', template: 'blog', category: 'blog', image: 'machuPicchu', publishedAt: '2025-01-13',
    title: p(t('What to Bring to Machu Picchu?', '¿Qué llevar a Machu Picchu?', 'O que levar para Machu Picchu?')),
    slug: p(t('what-to-bring-to-machu-picchu', 'que-llevar-a-machu-picchu', 'o-que-levar-para-machu-picchu')),
    excerpt: p(t('A short packing list for the citadel: documents, clothing and what to leave at the hotel.', 'Una lista breve para la ciudadela: documentos, ropa y qué dejar en el hotel.', 'Uma lista breve para a cidadela: documentos, roupas e o que deixar no hotel.')),
    blocks: [
      { blockType: 'hero', image: 'machuPicchu', heading: p(t('What to bring to Machu Picchu', 'Qué llevar a Machu Picchu', 'O que levar para Machu Picchu')), buttons: [] },
      { blockType: 'rich-text', body: [
        p(t('The weather changes quickly at 2,430 m. Pack light and in layers.', 'El clima cambia rápido a 2430 m. Lleve poco equipaje y vístase por capas.', 'O clima muda rápido a 2.430 m. Leve pouca bagagem e vista-se em camadas.')),
        { heading: p(t('Essentials', 'Imprescindibles', 'Essenciais')) },
        { list: [t('Original passport (it is checked at the entrance)', 'Pasaporte original (lo piden en el ingreso)', 'Passaporte original (é verificado na entrada)'), t('Printed or digital ticket', 'Entrada impresa o digital', 'Ingresso impresso ou digital'), t('Rain jacket and sun hat', 'Casaca impermeable y sombrero', 'Jaqueta impermeável e chapéu'), t('Refillable water bottle', 'Botella de agua reutilizable', 'Garrafa de água reutilizável'), t('Insect repellent and sunscreen', 'Repelente y bloqueador solar', 'Repelente e protetor solar')].map(p) },
      ] },
      { blockType: 'image', image: 'citadel', caption: 'Machu Picchu' },
      { blockType: 'rich-text', body: [
        { heading: p(t('What is not allowed', 'Qué no está permitido', 'O que não é permitido')) },
        p(t('Large backpacks, tripods, drones, umbrellas and single-use plastic bottles stay outside.', 'Mochilas grandes, trípodes, drones, paraguas y botellas de plástico de un solo uso se quedan fuera.', 'Mochilas grandes, tripés, drones, guarda-chuvas e garrafas plásticas descartáveis ficam de fora.')),
      ] },
      { blockType: 'cta', heading: p(t('Plan your visit with a local guide', 'Planifique su visita con un guía local', 'Planeje sua visita com um guia local')), button: { label: talk, url: whatsapp } },
      { blockType: 'page-cards', style: 'posts', heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')), pages: ['vistadome'] },
    ],
  }

  const home: SeedPage = {
    key: 'home', template: 'home', home: true, image: 'machuPicchu',
    title: p(t('Illapa Andean Cultures', 'Illapa Culturas Andinas', 'Illapa Culturas Andinas')),
    excerpt: p(t('Exclusive and personalized travel packages in the best destinations of Peru.', 'Paquetes de viaje exclusivos y personalizados en los mejores destinos del Perú.', 'Pacotes de viagem exclusivos e personalizados nos melhores destinos do Peru.')),
    blocks: [
      { blockType: 'hero', image: 'machuPicchu',
        heading: p(t('Explore the wonders of Cusco and Peru on a cultural journey', 'Explore las maravillas de Cusco y del Perú en un viaje cultural', 'Explore as maravilhas de Cusco e do Peru em uma viagem cultural')),
        text: p(t("Live a unique experience with our exclusive and personalized packages in Peru's best destinations.", 'Viva una experiencia única con nuestros paquetes exclusivos y personalizados en los mejores destinos del Perú.', 'Viva uma experiência única com nossos pacotes exclusivos e personalizados nos melhores destinos do Peru.')),
        buttons: [{ label: p(t('Contact sales', 'Contactar a ventas', 'Falar com vendas')), url: whatsapp }, { label: p(t('View tours', 'Ver tours', 'Ver passeios')), url: '/tours/' }] },
      { blockType: 'rich-text', heading: p(t('Travel with Illapa Culturas Andinas', 'Viaje con Illapa Culturas Andinas', 'Viaje com a Illapa Culturas Andinas')), body: [p(t(
        'We are a travel agency specialized in authentic experiences in Peru. For more than 25 years we have designed tailor-made trips — cultural tourism, nature and adventure — working with local communities and responsible tourism.',
        'Somos una agencia de viajes especializada en experiencias auténticas en el Perú. Desde hace más de 25 años diseñamos viajes a medida —turismo cultural, naturaleza y aventura— junto a comunidades locales y con turismo responsable.',
        'Somos uma agência de viagens especializada em experiências autênticas no Peru. Há mais de 25 anos criamos viagens sob medida — turismo cultural, natureza e aventura — junto a comunidades locais e com turismo responsável.'))] },
      { blockType: 'stats', items: [
        { value: '+50 k', label: p(t('Travelers served', 'Viajeros atendidos', 'Viajantes atendidos')) },
        { value: '+25', label: p(t('Years of experience', 'Años de experiencia', 'Anos de experiência')) },
        { value: '99%', label: p(t('Safety & comfort', 'Seguridad y comodidad', 'Segurança e conforto')) },
        { value: '+10', label: p(t('Exclusive routes', 'Rutas exclusivas', 'Rotas exclusivas')) },
      ] },
      { blockType: 'logos', heading: p(t('Certifications', 'Certificaciones', 'Certificações')), items: [
        { name: 'Safe Travels', image: 'safeTravel' }, { name: 'ISO 9001', image: 'iso9001' }, { name: 'TourCert', image: 'tourCert' }, { name: 'IATA', image: 'iata' },
      ] },
      { blockType: 'page-cards', style: 'tours', heading: p(t('Our best selling tours', 'Nuestros tours más vendidos', 'Nossos passeios mais vendidos')),
        text: p(t('Traveler favorites: our most requested experiences.', 'Los favoritos de los viajeros: nuestras experiencias más solicitadas.', 'Os favoritos dos viajantes: nossas experiências mais solicitadas.')),
        pages: ['cusco-7', 'salkantay-4'], more: { label: p(t('View all tours', 'Ver todos los tours', 'Ver todos os passeios')), url: '/tours/' } },
      { blockType: 'cta', image: 'vinicunca', heading: p(t('Feel the spirit of the Andes', 'Sienta el espíritu de los Andes', 'Sinta o espírito dos Andes')),
        text: p(t('Walk the land of the Pachamama and the Inca Empire with people who live there.', 'Recorra la tierra de la Pachamama y del Imperio inca con quienes viven en ella.', 'Percorra a terra da Pachamama e do Império Inca com quem vive nela.')),
        button: { label: p(t('Begin your journey', 'Empiece su viaje', 'Comece sua viagem')), url: whatsapp } },
      { blockType: 'features', heading: p(t('Why travel with us', 'Por qué viajar con nosotros', 'Por que viajar conosco')), items: [
        { image: 'quality', title: p(t('Quality control', 'Control de calidad', 'Controle de qualidade')), text: p(t('We vet every hotel, transport service and activity.', 'Evaluamos cada hotel, transporte y actividad.', 'Avaliamos cada hotel, transporte e atividade.')) },
        { image: 'tailorMade', title: p(t('Tailor-made trips', 'Viajes a medida', 'Viagens sob medida')), text: p(t('Flexible itineraries built around your interests and energy.', 'Itinerarios flexibles según sus intereses y su ritmo.', 'Itinerários flexíveis conforme seus interesses e seu ritmo.')) },
        { image: 'guides', title: p(t('Passionate guides', 'Guías apasionados', 'Guias apaixonados')), text: p(t('Local storytellers who know every corner.', 'Narradores locales que conocen cada rincón.', 'Contadores de histórias locais que conhecem cada canto.')) },
        { image: 'community', title: p(t('Respect for the community', 'Respeto por la comunidad', 'Respeito pela comunidade')), text: p(t('Direct partnerships with local families and fair wages.', 'Alianzas directas con familias locales y salarios justos.', 'Parcerias diretas com famílias locais e salários justos.')) },
        { image: 'environment', title: p(t('Respect for the environment', 'Respeto por el ambiente', 'Respeito pelo meio ambiente')), text: p(t('Sustainable practices that protect the Andean ecosystem.', 'Prácticas sostenibles que protegen el ecosistema andino.', 'Práticas sustentáveis que protegem o ecossistema andino.')) },
      ] },
      { blockType: 'features', heading: p(t('Our commitments with society and the environment', 'Nuestros compromisos con la sociedad y el ambiente', 'Nossos compromissos com a sociedade e o meio ambiente')), items: [
        { title: p(t('One million trees for Machu Picchu', 'Un millón de árboles para Machu Picchu', 'Um milhão de árvores para Machu Picchu')) },
        { title: p(t('Improved rural housing', 'Vivienda rural mejorada', 'Moradia rural melhorada')) },
        { title: p(t('Native plant botanical garden in Zurite', 'Jardín botánico de plantas nativas en Zurite', 'Jardim botânico de plantas nativas em Zurite')) },
      ] },
      // Testimonios de muestra: se sustituyen por opiniones reales antes de publicar el sitio.
      { blockType: 'testimonials', heading: p(t('What travelers say', 'Lo que dicen los viajeros', 'O que dizem os viajantes')), items: [1, 2, 3].map(index => ({
        quote: p(t('Sample text: replace it with the real review of a traveler.', 'Texto de ejemplo: sustitúyalo por la opinión real de un viajero.', 'Texto de exemplo: substitua pela opinião real de um viajante.')),
        author: p(t(`Traveler name ${index}`, `Nombre del viajero ${index}`, `Nome do viajante ${index}`)), origin: p(t('Country', 'País', 'País')), rating: 5 })) },
      { blockType: 'page-cards', style: 'posts', heading: p(t('Travel guide: discover Peru with Illapa', 'Guía de viaje: descubra el Perú con Illapa', 'Guia de viagem: descubra o Peru com a Illapa')),
        pages: ['vistadome', 'what-to-bring'], more: { label: p(t('Visit the travel guide', 'Ver la guía de viaje', 'Ver o guia de viagem')), url: '/blog/' } },
    ],
  }

  const cultural = p(t('Cultural tours', 'Tours culturales', 'Passeios culturais')), trekking = p(t('Trekking tours', 'Tours de trekking', 'Passeios de trekking'))
  const guide = p(t('Travel guide', 'Guía de viaje', 'Guia de viagem'))
  return {
    tagline: p(t('Andean cultures, lived with those who keep them', 'Culturas andinas, vividas con quienes las mantienen', 'Culturas andinas, vividas com quem as mantém')),
    categories: [
      { key: 'tours', title: p(t('Tours', 'Tours', 'Passeios')), slug: 'tours', image: 'machuPicchu',
        description: p(t('Cultural journeys and treks through Cusco and Peru, in small groups with local guides.', 'Viajes culturales y caminatas por Cusco y el Perú, en grupos pequeños con guías locales.', 'Viagens culturais e trilhas por Cusco e pelo Peru, em grupos pequenos com guias locais.')) },
      { key: 'cultural', title: cultural, slug: p(t('cultural', 'culturales', 'culturais')), parent: 'tours', image: 'moray' },
      { key: 'trekking', title: trekking, slug: 'trekking', parent: 'tours', image: 'citadel' },
      { key: 'blog', title: guide, slug: 'blog', image: 'blogTrain',
        description: p(t('Practical advice to plan your trip to Peru.', 'Consejos prácticos para planificar su viaje al Perú.', 'Dicas práticas para planejar sua viagem ao Peru.')) },
    ],
    menu: [
      { label: p(t('Tours', 'Tours', 'Passeios')), url: '/tours/', category: 'tours', children: [{ label: cusco7.title, page: 'cusco-7' }, { label: salkantay.title, page: 'salkantay-4' }],
        image: 'citadel', text: p(t('Machu Picchu, the Sacred Valley and the high Andes, at your own pace.', 'Machu Picchu, el Valle Sagrado y los Andes altos, a su ritmo.', 'Machu Picchu, o Vale Sagrado e os altos Andes, no seu ritmo.')) },
      { label: cultural, url: '', category: 'cultural' },
      { label: trekking, url: '', category: 'trekking' },
      { label: guide, url: '', category: 'blog' },
    ],
    footer: {
      about: p(t('We are a Cusco-based company with a presence in Lima, Puno and Arequipa, focused on serving every traveler well.', 'Somos una empresa cusqueña con presencia en Lima, Puno y Arequipa, dedicada a atender bien a cada viajero.', 'Somos uma empresa de Cusco com presença em Lima, Puno e Arequipa, dedicada a atender bem cada viajante.')),
      legal: p(t('ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. All rights reserved.', 'ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. Todos los derechos reservados.', 'ILLAPA CULTURAS ANDINAS INVERSIONES SRL · RUC 20526716397. Todos os direitos reservados.')),
      columns: [
        { title: p(t('Destinations', 'Destinos', 'Destinos')), links: [{ label: cultural, category: 'cultural' }, { label: trekking, category: 'trekking' }] },
        { title: p(t('Useful information', 'Información útil', 'Informações úteis')), links: [{ label: guide, category: 'blog' }, { label: vistadome.title, page: 'vistadome' }] },
      ],
    },
    pages: [cusco7, salkantay, vistadome, whatToBring, home],
  }
}
