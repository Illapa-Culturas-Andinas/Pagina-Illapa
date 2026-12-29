import { guidesBlock } from './experiences.ts'
import { line as text, t, type Localize, type SeedPage } from './types.ts'
import type { Shared } from './shared.ts'

/** Las dos fichas de tour de la demostración. */
export function cusco7(p: Localize, common: Shared): SeedPage {
  const { meals, hotel, moderate, talk, contactBlock, whatsapp } = common
  const page: SeedPage = {
    key: 'cusco-7',
    template: 'tour',
    category: 'cultural-tours',
    image: 'moray',
    title: p(
      t(
        'Cusco 7 Days Tour: Machu Picchu & Sacred Valley',
        'Cusco 7 días: Machu Picchu y Valle Sagrado',
        'Cusco 7 dias: Machu Picchu e Vale Sagrado',
      ),
    ),
    slug: p(t('cusco-7-days', 'cusco-7-dias', 'cusco-7-dias')),
    excerpt: p(
      t(
        'Cusco, the Sacred Valley, Machu Picchu, Maras, Moray and Rainbow Mountain in one cultural journey.',
        'Cusco, el Valle Sagrado, Machu Picchu, Maras, Moray y la Montaña de Colores en un solo viaje cultural.',
        'Cusco, o Vale Sagrado, Machu Picchu, Maras, Moray e a Montanha Colorida em uma só viagem cultural.',
      ),
    ),
    blocks: [
      {
        blockType: 'hero',
        image: 'moray',
        heading: p(
          t(
            'Cusco 7 Day Tour: Machu Picchu, Sacred Valley & Rainbow Mountain',
            'Cusco en 7 días: Machu Picchu, Valle Sagrado y Montaña de Colores',
            'Cusco em 7 dias: Machu Picchu, Vale Sagrado e Montanha Colorida',
          ),
        ),
        text: p(
          t(
            'Seven days through the heart of the Inca world, with local guides and small groups.',
            'Siete días por el corazón del mundo inca, con guías locales y grupos pequeños.',
            'Sete dias pelo coração do mundo inca, com guias locais e grupos pequenos.',
          ),
        ),
        buttons: [{ label: talk, url: whatsapp }],
      },
      {
        blockType: 'tour-facts',
        days: 7,
        nights: 6,
        priceFrom: 900,
        currency: 'USD',
        groupSize: p(t('Up to 12', 'Hasta 12', 'Até 12')),
        maxAltitude: '4,200 m',
        difficulty: moderate,
        route: p(
          t(
            'Cusco · Sacred Valley · Machu Picchu · Maras & Moray · Rainbow Mountain',
            'Cusco · Valle Sagrado · Machu Picchu · Maras y Moray · Montaña de Colores',
            'Cusco · Vale Sagrado · Machu Picchu · Maras e Moray · Montanha Colorida',
          ),
        ),
      },
      {
        blockType: 'rich-text',
        heading: p(t('Overview', 'Resumen', 'Resumo')),
        body: [
          p(
            t(
              'A seven-day cultural journey through Cusco and its surroundings: the landmarks of the Imperial City, the Pisac market, the Ollantaytambo fortress, the Maras salt mines, the circular terraces of Moray and the hike to Rainbow Mountain.',
              'Un viaje cultural de siete días por Cusco y sus alrededores: los monumentos de la Ciudad Imperial, el mercado de Pisac, la fortaleza de Ollantaytambo, las salineras de Maras, los andenes circulares de Moray y la caminata a la Montaña de Colores.',
              'Uma viagem cultural de sete dias por Cusco e arredores: os monumentos da Cidade Imperial, o mercado de Pisac, a fortaleza de Ollantaytambo, as salinas de Maras, os terraços circulares de Moray e a caminhada à Montanha Colorida.',
            ),
          ),
          p(
            t(
              'The trip ends with a Toritos de Pucará painting workshop with a local artisan.',
              'El viaje termina con un taller de pintura de Toritos de Pucará con un artesano local.',
              'A viagem termina com uma oficina de pintura de Toritos de Pucará com um artesão local.',
            ),
          ),
        ],
      },
      {
        blockType: 'list',
        kicker: p(t('Places', 'Lugares', 'Lugares')),
        heading: p(t('You will visit', 'Que visitará', 'Que você visitará')),
        items: [
          'Cusco',
          p(t('Sacred Valley', 'Valle Sagrado', 'Vale Sagrado')),
          'Machu Picchu',
          p(t('Maras and Moray', 'Maras y Moray', 'Maras e Moray')),
          p(t('Rainbow Mountain', 'Montaña de Colores', 'Montanha Colorida')),
        ].map(text),
      },
      {
        blockType: 'itinerary',
        heading: p(t('Detailed itinerary', 'Itinerario detallado', 'Itinerário detalhado')),
        days: [
          {
            title: `${p(t('Arrival in Cusco', 'Llegada a Cusco', 'Chegada a Cusco'))}`,
            summary: p(
              t(
                'Airport pickup, transfer to the hotel and a free day to acclimatize.',
                'Recojo en el aeropuerto, traslado al hotel y día libre para aclimatarse.',
                'Traslado do aeroporto ao hotel e dia livre para aclimatação.',
              ),
            ),
            accommodation: hotel,
            altitude: '3,400 m',
            images: ['cusco', 'qoricancha'],
            description: p(
              t(
                'Welcome to the Imperial City. Airport pickup and transfer to the hotel; free day to acclimatize.',
                'Bienvenida a la Ciudad Imperial. Recojo en el aeropuerto y traslado al hotel; día libre para aclimatarse.',
                'Boas-vindas à Cidade Imperial. Traslado do aeroporto ao hotel; dia livre para aclimatação.',
              ),
            ),
          },
          {
            title: `${p(t('Cusco City Tour', 'City tour en Cusco', 'City tour em Cusco'))}`,
            summary: p(
              t(
                'The Cathedral, Qoricancha and four Inca sites above the city.',
                'La Catedral, Qoricancha y cuatro sitios incas sobre la ciudad.',
                'A Catedral, Qoricancha e quatro sítios incas acima da cidade.',
              ),
            ),
            meals: meals.b,
            accommodation: hotel,
            images: ['sacsayhuaman'],
            description: p(
              t(
                'Cathedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará and Tambomachay.',
                'Catedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará y Tambomachay.',
                'Catedral, Qoricancha, Sacsayhuamán, Qenqo, Puca Pucará e Tambomachay.',
              ),
            ),
          },
          {
            title: `${p(t('Sacred Valley of the Incas', 'Valle Sagrado de los Incas', 'Vale Sagrado dos Incas'))}`,
            summary: p(
              t(
                'Pisac, Urubamba and Ollantaytambo; train to Aguas Calientes.',
                'Pisac, Urubamba y Ollantaytambo; tren a Aguas Calientes.',
                'Pisac, Urubamba e Ollantaytambo; trem para Aguas Calientes.',
              ),
            ),
            meals: meals.bl,
            accommodation: hotel,
            altitude: '2,792 m',
            images: ['pisac', 'ollantaytambo', 'train'],
            description: p(
              t(
                'Pisac terraces and textile market, lunch in Urubamba, Ollantaytambo and train to Aguas Calientes.',
                'Andenes y mercado textil de Pisac, almuerzo en Urubamba, Ollantaytambo y tren a Aguas Calientes.',
                'Terraços e mercado têxtil de Pisac, almoço em Urubamba, Ollantaytambo e trem para Aguas Calientes.',
              ),
            ),
          },
          {
            title: `Machu Picchu`,
            summary: p(
              t(
                'Guided visit to the citadel and return to Cusco.',
                'Visita guiada a la ciudadela y regreso a Cusco.',
                'Visita guiada à cidadela e retorno a Cusco.',
              ),
            ),
            meals: meals.bl,
            accommodation: hotel,
            altitude: '2,430 m',
            images: ['citadel'],
            description: p(
              t(
                'Bus to the entrance and a two-hour guided tour of the citadel. Train back to Ollantaytambo and transfer to Cusco.',
                'Bus a la entrada y visita guiada de dos horas a la ciudadela. Tren de regreso a Ollantaytambo y traslado a Cusco.',
                'Ônibus até a entrada e visita guiada de duas horas à cidadela. Trem de volta a Ollantaytambo e traslado a Cusco.',
              ),
            ),
          },
          {
            title: `${p(t('Maras salt mines and Moray', 'Salineras de Maras y Moray', 'Salinas de Maras e Moray'))}`,
            summary: p(
              t(
                'The salt ponds of Maras and the circular terraces of Moray.',
                'Las pozas de sal de Maras y los andenes circulares de Moray.',
                'Os poços de sal de Maras e os terraços circulares de Moray.',
              ),
            ),
            meals: meals.bl,
            accommodation: hotel,
            altitude: '3,500 m',
            images: ['maras', 'moray'],
            description: p(
              t(
                'About 4,500 salt ponds worked since Inca times, and the circular terraces of Moray.',
                'Unas 4500 pozas de sal trabajadas desde tiempos incas y los andenes circulares de Moray.',
                'Cerca de 4.500 poços de sal trabalhados desde os tempos incas e os terraços circulares de Moray.',
              ),
            ),
          },
          {
            title: `${p(t('Rainbow Mountain hike', 'Caminata a la Montaña de Colores', 'Caminhada à Montanha Colorida'))}`,
            summary: p(
              t(
                'Early hike to Vinicunca and return to Cusco.',
                'Caminata temprana a Vinicunca y regreso a Cusco.',
                'Caminhada cedo a Vinicunca e retorno a Cusco.',
              ),
            ),
            meals: meals.bl,
            accommodation: hotel,
            altitude: '4,100 m',
            images: ['vinicunca'],
            description: p(
              t(
                'Early departure to Vinicunca, past snow peaks, alpacas and llamas. Return to Cusco.',
                'Salida temprano hacia Vinicunca, entre nevados, alpacas y llamas. Regreso a Cusco.',
                'Saída cedo para Vinicunca, entre picos nevados, alpacas e lhamas. Retorno a Cusco.',
              ),
            ),
          },
          {
            title: `${p(t('Toritos workshop and departure', 'Taller de toritos y salida', 'Oficina de toritos e partida'))}`,
            summary: p(
              t(
                'Painting workshop with a local artisan and transfer to the airport.',
                'Taller de pintura con un artesano local y traslado al aeropuerto.',
                'Oficina de pintura com um artesão local e traslado ao aeroporto.',
              ),
            ),
            meals: meals.bl,
            images: ['toritos'],
            description: p(
              t(
                'Painting workshop with a local artisan. Transfer to the airport three hours before your flight.',
                'Taller de pintura con un artesano local. Traslado al aeropuerto tres horas antes de su vuelo.',
                'Oficina de pintura com um artesão local. Traslado ao aeroporto três horas antes do voo.',
              ),
            ),
          },
        ],
      },
      {
        blockType: 'includes',
        heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: [
          t('6 nights of hotel accommodation', '6 noches de hotel', '6 noites de hotel'),
          t('Professional guide', 'Guía profesional', 'Guia profissional'),
          t('Shared transportation', 'Transporte compartido', 'Transporte compartilhado'),
          t('Entrance tickets', 'Entradas a los atractivos', 'Ingressos para as atrações'),
          t('Meals as per itinerary', 'Comidas según itinerario', 'Refeições conforme o itinerário'),
          t('Toritos de Pucará workshop', 'Taller de Toritos de Pucará', 'Oficina de Toritos de Pucará'),
        ].map(item => text(p(item))),
        excluded: [
          t('Travel insurance', 'Seguro de viaje', 'Seguro de viagem'),
          t('Beverages with meals', 'Bebidas en las comidas', 'Bebidas nas refeições'),
          t('Tips (optional)', 'Propinas (opcionales)', 'Gorjetas (opcionais)'),
          t(
            'Domestic and international flights',
            'Vuelos nacionales e internacionales',
            'Voos nacionais e internacionais',
          ),
        ].map(item => text(p(item))),
      },
      {
        blockType: 'pricing',
        heading: p(t('Prices', 'Precios', 'Preços')),
        currency: 'USD',
        text: p(
          t(
            'Price per person, valid for bookings of at least two people.',
            'Precio por persona, válido para reservas de al menos dos personas.',
            'Preço por pessoa, válido para reservas de pelo menos duas pessoas.',
          ),
        ),
        rows: [
          {
            label: p(t('From 2 travelers', 'Desde 2 viajeros', 'A partir de 2 viajantes')),
            price: 900,
            note: p(t('Shared services', 'Servicios compartidos', 'Serviços compartilhados')),
          },
        ],
        button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: whatsapp },
      },
      {
        blockType: 'gallery',
        heading: p(t('Places to visit', 'Lugares por visitar', 'Lugares para visitar')),
        images: ['cusco', 'qoricancha', 'sacsayhuaman', 'pisac', 'ollantaytambo', 'citadel', 'maras', 'vinicunca'],
      },
      {
        blockType: 'map',
        heading: p(t('Where it happens', 'Dónde ocurre', 'Onde acontece')),
        latitude: -13.532,
        longitude: -71.9675,
        zoom: 9,
        label: 'Cusco',
      },
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: [
          {
            question: p(t('How much does the tour cost?', '¿Cuánto cuesta el tour?', 'Quanto custa o passeio?')),
            answer: p(
              t(
                'From USD 900 per person, based on two travelers.',
                'Desde USD 900 por persona, en base a dos viajeros.',
                'A partir de USD 900 por pessoa, com base em dois viajantes.',
              ),
            ),
          },
          {
            question: p(t('Is Machu Picchu included?', '¿Está incluido Machu Picchu?', 'Machu Picchu está incluído?')),
            answer: p(
              t(
                'Yes, on day 4, after a night in Aguas Calientes.',
                'Sí, el día 4, tras una noche en Aguas Calientes.',
                'Sim, no dia 4, após uma noite em Aguas Calientes.',
              ),
            ),
          },
          {
            question: p(
              t(
                'How hard is Rainbow Mountain?',
                '¿Qué tan exigente es la Montaña de Colores?',
                'Quão exigente é a Montanha Colorida?',
              ),
            ),
            answer: p(
              t(
                'Moderate to challenging because of the altitude. Breakfast and lunch are included.',
                'De moderada a exigente por la altitud. Incluye desayuno y almuerzo.',
                'De moderada a exigente por causa da altitude. Inclui café da manhã e almoço.',
              ),
            ),
          },
          {
            question: p(t('What should I bring?', '¿Qué debo llevar?', 'O que devo levar?')),
            answer: p(
              t(
                'Passport, cash, sunscreen, hiking boots, a warm jacket and a rain jacket.',
                'Pasaporte, efectivo, bloqueador solar, botas de caminata, abrigo y casaca impermeable.',
                'Passaporte, dinheiro, protetor solar, botas de caminhada, agasalho e jaqueta impermeável.',
              ),
            ),
          },
          {
            question: p(t('What is not included?', '¿Qué no está incluido?', 'O que não está incluído?')),
            answer: p(
              t(
                'Flights, travel insurance, drinks and optional tips.',
                'Vuelos, seguro de viaje, bebidas y propinas opcionales.',
                'Voos, seguro de viagem, bebidas e gorjetas opcionais.',
              ),
            ),
          },
        ],
      },
      contactBlock,
      {
        blockType: 'page-cards',
        style: 'tours',
        heading: p(t('Related trips', 'Viajes relacionados', 'Viagens relacionadas')),
        pages: ['salkantay-4'],
      },
      guidesBlock(p),
    ],
  }
  return page
}

export function salkantay(p: Localize, common: Shared): SeedPage {
  const { meals, hotel, talk, contactBlock, whatsapp } = common
  const page: SeedPage = {
    key: 'salkantay-4',
    template: 'tour',
    category: 'trekking-tours',
    image: 'citadel',
    title: p(
      t(
        'Salkantay Trek 4 Days to Machu Picchu',
        'Salkantay 4 días a Machu Picchu',
        'Trilha Salkantay 4 dias a Machu Picchu',
      ),
    ),
    slug: p(t('salkantay-4-days', 'salkantay-4-dias', 'salkantay-4-dias')),
    excerpt: p(
      t(
        'The classic alternative trek to Machu Picchu, under the Salkantay snow peak.',
        'La ruta alternativa clásica a Machu Picchu, al pie del nevado Salkantay.',
        'A rota alternativa clássica a Machu Picchu, aos pés do nevado Salkantay.',
      ),
    ),
    blocks: [
      {
        blockType: 'hero',
        image: 'citadel',
        heading: p(
          t(
            'Salkantay Trek to Machu Picchu in 4 days',
            'Camino Salkantay a Machu Picchu en 4 días',
            'Trilha Salkantay a Machu Picchu em 4 dias',
          ),
        ),
        text: p(
          t(
            'High passes, cloud forest and the citadel at sunrise.',
            'Pasos de altura, bosque nuboso y la ciudadela al amanecer.',
            'Passos de altitude, floresta nublada e a cidadela ao amanhecer.',
          ),
        ),
        buttons: [{ label: talk, url: whatsapp }],
      },
      {
        blockType: 'tour-facts',
        days: 4,
        nights: 3,
        priceFrom: 530,
        currency: 'USD',
        groupSize: p(t('Up to 12', 'Hasta 12', 'Até 12')),
        maxAltitude: '4,630 m',
        difficulty: p(t('Challenging', 'Exigente', 'Exigente')),
        route: 'Cusco · Soraypampa · Hidroeléctrica · Aguas Calientes · Machu Picchu',
      },
      {
        blockType: 'rich-text',
        heading: p(t('Overview', 'Resumen', 'Resumo')),
        body: [
          p(
            t(
              'Four days on foot from Soraypampa to Machu Picchu, with one hotel night and two nights in camp.',
              'Cuatro días a pie desde Soraypampa hasta Machu Picchu, con una noche de hotel y dos de campamento.',
              'Quatro dias a pé de Soraypampa a Machu Picchu, com uma noite de hotel e duas de acampamento.',
            ),
          ),
        ],
      },
      {
        blockType: 'list',
        kicker: p(t('Places', 'Lugares', 'Lugares')),
        heading: p(t('You will visit', 'Que visitará', 'Que você visitará')),
        items: [
          'Soraypampa',
          p(t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay')),
          p(t('Salkantay Pass', 'Abra Salkantay', 'Passo Salkantay')),
          'Aguas Calientes',
          'Machu Picchu',
        ].map(text),
      },
      {
        blockType: 'itinerary',
        heading: p(t('Detailed itinerary', 'Itinerario detallado', 'Itinerário detalhado')),
        days: [
          {
            title: `Cusco – Soraypampa – ${p(t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay'))}`,
            meals: meals.bl,
            accommodation: p(t('Camp', 'Campamento', 'Acampamento')),
            altitude: '4,200 m',
            images: [],
          },
          {
            title: `${p(t('Salkantay Pass', 'Abra Salkantay', 'Passo Salkantay'))} – Chaullay`,
            meals: meals.bl,
            accommodation: p(t('Camp', 'Campamento', 'Acampamento')),
            altitude: '4,630 m',
            images: [],
          },
          {
            title: `Chaullay – Hidroeléctrica – Aguas Calientes`,
            meals: meals.bl,
            accommodation: hotel,
            altitude: '2,040 m',
            images: ['train'],
          },
          { title: `Machu Picchu – Cusco`, meals: meals.b, altitude: '2,430 m', images: ['citadel'] },
        ],
      },
      {
        blockType: 'includes',
        heading: p(t("What's included", 'Qué incluye', 'O que inclui')),
        included: [
          t(
            '1 hotel night and 2 camp nights',
            '1 noche de hotel y 2 de campamento',
            '1 noite de hotel e 2 de acampamento',
          ),
          t('Professional guide', 'Guía profesional', 'Guia profissional'),
          t('Transportation', 'Transporte', 'Transporte'),
          t('Machu Picchu ticket', 'Entrada a Machu Picchu', 'Ingresso para Machu Picchu'),
        ].map(item => text(p(item))),
        excluded: [
          t('Sleeping bag', 'Bolsa de dormir', 'Saco de dormir'),
          t('Travel insurance', 'Seguro de viaje', 'Seguro de viagem'),
          t('Tips (optional)', 'Propinas (opcionales)', 'Gorjetas (opcionais)'),
        ].map(item => text(p(item))),
      },
      {
        blockType: 'pricing',
        heading: p(t('Prices', 'Precios', 'Preços')),
        currency: 'USD',
        rows: [{ label: p(t('From 2 travelers', 'Desde 2 viajeros', 'A partir de 2 viajantes')), price: 530 }],
        button: { label: p(t('Book now', 'Reservar ahora', 'Reservar agora')), url: whatsapp },
      },
      { blockType: 'gallery', images: ['citadel', 'train', 'vinicunca'] },
      { blockType: 'map', latitude: -13.1631, longitude: -72.545, zoom: 10, label: 'Machu Picchu' },
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: [
          {
            question: p(
              t(
                'Do I need previous trekking experience?',
                '¿Necesito experiencia previa en trekking?',
                'Preciso de experiência prévia em trekking?',
              ),
            ),
            answer: p(
              t(
                'Good physical condition and two days of acclimatization in Cusco are enough.',
                'Basta buena condición física y dos días de aclimatación en Cusco.',
                'Basta boa condição física e dois dias de aclimatação em Cusco.',
              ),
            ),
          },
          {
            question: p(t('When is the best season?', '¿Cuál es la mejor temporada?', 'Qual é a melhor temporada?')),
            answer: p(
              t(
                'From April to October, the dry season.',
                'De abril a octubre, la temporada seca.',
                'De abril a outubro, a estação seca.',
              ),
            ),
          },
          {
            question: p(t('How cold does it get?', '¿Cuánto frío hace?', 'Quão frio fica?')),
            answer: p(
              t(
                'Below freezing on the first night; bring a warm sleeping bag.',
                'Bajo cero la primera noche; lleve una bolsa de dormir abrigada.',
                'Abaixo de zero na primeira noite; leve um saco de dormir quente.',
              ),
            ),
          },
        ],
      },
      contactBlock,
      {
        blockType: 'page-cards',
        style: 'tours',
        heading: p(t('Related trips', 'Viajes relacionados', 'Viagens relacionadas')),
        pages: ['cusco-7'],
      },
      guidesBlock(p),
    ],
  }
  return page
}
