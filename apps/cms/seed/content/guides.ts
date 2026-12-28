import { toursBlock } from './experiences.ts'
import type { ImageKey } from './images.ts'
import { pillarNotes, sectionUrl, tourHubUrl, type Cluster } from './sections.ts'
import { line as text, t, type Localize, type SeedBlock, type SeedPage, type T } from './types.ts'

type Guide = {
  key: string
  slug: T
  image: ImageKey
  /** Foto apaisada para la cabecera, si la de la tarjeta no da para tanto. */
  cover?: ImageKey
  publishedAt: string
  title: T
  excerpt: T
  intro: T
  /** Destinos y experiencias de los que trata: enlaza el artículo con ellos y con sus tours. */
  topics: string[]
  /** Grupo al que pertenece: enlaza con su guía pilar y con sus tours. */
  cluster?: Cluster
  sections: { heading: T; body?: T; list?: T[] }[]
  table?: { heading: T; columns: T[]; rows: T[][] }
  questions: [question: T, answer: T][]
}

/** Artículos prácticos, resumidos de los que la empresa ya publica en su web actual. */
const guides: Guide[] = [
  {
    key: 'best-time',
    cluster: 'machu-picchu',
    topics: ['machu-picchu', 'inca-trail'],
    slug: t(
      'best-time-to-visit-machu-picchu',
      'mejor-epoca-para-visitar-machu-picchu',
      'melhor-epoca-para-visitar-machu-picchu',
    ),
    image: 'citadelMist',
    publishedAt: '2024-11-20',
    title: t(
      'Best time to visit Machu Picchu',
      'Mejor época para visitar Machu Picchu',
      'Melhor época para visitar Machu Picchu',
    ),
    excerpt: t(
      'Dry season, rainy season or the months in between: what changes in each one.',
      'Temporada seca, de lluvias o los meses intermedios: qué cambia en cada una.',
      'Estação seca, chuvosa ou os meses intermediários: o que muda em cada uma.',
    ),
    intro: t(
      'The best time is the dry season, from May to September: stable weather, clear skies and little rain. But each season has its reasons.',
      'La mejor época es la temporada seca, de mayo a setiembre: clima estable, cielos despejados y poca lluvia. Pero cada temporada tiene sus razones.',
      'A melhor época é a estação seca, de maio a setembro: clima estável, céu limpo e pouca chuva. Mas cada estação tem suas razões.',
    ),
    sections: [
      {
        heading: t('Dry season: May to September', 'Temporada seca: mayo a setiembre', 'Estação seca: maio a setembro'),
        body: t(
          'Sunny days between 15 and 25 °C, ideal for walking. It is also when most people come, above all in June and July: book tickets and tours several months ahead.',
          'Días soleados entre 15 y 25 °C, ideales para caminar. También es cuando llega más gente, sobre todo en junio y julio: reserve entradas y tours con varios meses.',
          'Dias ensolarados entre 15 e 25 °C, ideais para caminhar. Também é quando chega mais gente, sobretudo em junho e julho: reserve ingressos e passeios com vários meses.',
        ),
      },
      {
        heading: t(
          'Rainy season: November to March',
          'Temporada de lluvias: noviembre a marzo',
          'Estação chuvosa: novembro a março',
        ),
        body: t(
          'Fewer visitors and very green landscapes. In exchange, slippery trails and low clouds. The [Inca Trail](inca-trail) closes in February for maintenance.',
          'Menos visitantes y paisajes muy verdes. A cambio, senderos resbalosos y nubes bajas. El [Camino Inca](inca-trail) cierra en febrero por mantenimiento.',
          'Menos visitantes e paisagens muito verdes. Em troca, trilhas escorregadias e nuvens baixas. A [Trilha Inca](inca-trail) fecha em fevereiro para manutenção.',
        ),
      },
      {
        heading: t('April and October', 'Abril y octubre', 'Abril e outubro'),
        body: t(
          'The middle ground: fairly dry weather, green vegetation and fewer people. Bring a rain jacket just in case.',
          'El punto medio: clima bastante seco, vegetación verde y menos gente. Lleve una casaca impermeable por si acaso.',
          'O meio-termo: clima bastante seco, vegetação verde e menos gente. Leve uma jaqueta impermeável por precaução.',
        ),
      },
    ],
    questions: [
      [
        t('When are there fewer tourists?', '¿Cuándo hay menos turistas?', 'Quando há menos turistas?'),
        t(
          'In the rainy season, especially in January and February.',
          'En la temporada de lluvias, sobre todo en enero y febrero.',
          'Na estação chuvosa, sobretudo em janeiro e fevereiro.',
        ),
      ],
      [
        t('And to walk the Inca Trail?', '¿Y para hacer el Camino Inca?', 'E para fazer a Trilha Inca?'),
        t(
          'From May to September, when the trail is safer and the views are clear.',
          'De mayo a setiembre, cuando el camino es más seguro y las vistas están despejadas.',
          'De maio a setembro, quando a trilha é mais segura e as vistas estão limpas.',
        ),
      ],
    ],
  },
  {
    key: 'getting-there',
    cluster: 'machu-picchu',
    topics: ['machu-picchu', 'cusco', 'inca-trail'],
    slug: t(
      'how-to-travel-from-cusco-to-machu-picchu',
      'como-viajar-de-cusco-a-machu-picchu',
      'como-viajar-de-cusco-a-machu-picchu',
    ),
    image: 'hidroelectrica',
    cover: 'train',
    publishedAt: '2025-05-30',
    title: t(
      'How to travel from Cusco to Machu Picchu',
      'Cómo viajar de Cusco a Machu Picchu',
      'Como viajar de Cusco a Machu Picchu',
    ),
    excerpt: t(
      'By train, on foot or via Hidroeléctrica: the three ways to get there.',
      'En tren, a pie o por Hidroeléctrica: las tres formas de llegar.',
      'De trem, a pé ou por Hidroeléctrica: as três formas de chegar.',
    ),
    intro: t(
      'All routes lead to Aguas Calientes, the town at the foot of the citadel. What changes is the time, the budget and how much you want to walk.',
      'Todas las rutas llevan a Aguas Calientes, el pueblo al pie de la ciudadela. Lo que cambia es el tiempo, el presupuesto y cuánto quiere caminar.',
      'Todas as rotas levam a Aguas Calientes, o povoado aos pés da cidadela. O que muda é o tempo, o orçamento e quanto você quer caminhar.',
    ),
    sections: [
      {
        heading: t('By train', 'En tren', 'De trem'),
        body: t(
          'The fastest and most common way. Trains leave from San Pedro, Poroy or Ollantaytambo, which is about 1 hour 45 minutes by road from Cusco. Buy your ticket in advance and carry your passport.',
          'La forma más rápida y común. Los trenes salen de San Pedro, Poroy u Ollantaytambo, que está a cerca de 1 hora 45 minutos de Cusco por carretera. Compre su boleto con anticipación y lleve su pasaporte.',
          'A forma mais rápida e comum. Os trens saem de San Pedro, Poroy ou Ollantaytambo, que fica a cerca de 1 hora e 45 minutos de Cusco por estrada. Compre sua passagem com antecedência e leve seu passaporte.',
        ),
      },
      {
        heading: t('On foot', 'A pie', 'A pé'),
        body: t(
          'The [Inca Trail](inca-trail) takes 4 days, or [2 in its short version](inca-trail-2). The [Salkantay route](salkantay) takes 4 or 5 days.',
          'El [Camino Inca](inca-trail) toma 4 días, o [2 en su versión corta](inca-trail-2). La [ruta de Salkantay](salkantay), 4 o 5 días.',
          'A [Trilha Inca](inca-trail) leva 4 dias, ou [2 na versão curta](inca-trail-2). A [rota de Salkantay](salkantay), 4 ou 5 dias.',
        ),
      },
      {
        heading: t('Via Hidroeléctrica', 'Por Hidroeléctrica', 'Por Hidroeléctrica'),
        body: t(
          'The most affordable option: by road to Hidroeléctrica and then a 3 to 4 hour walk to Aguas Calientes.',
          'La opción más económica: por carretera hasta Hidroeléctrica y luego una caminata de 3 a 4 horas hasta Aguas Calientes.',
          'A opção mais econômica: por estrada até Hidroeléctrica e depois uma caminhada de 3 a 4 horas até Aguas Calientes.',
        ),
      },
    ],
    questions: [
      [
        t(
          'How do I get from Aguas Calientes to the citadel?',
          '¿Cómo subo de Aguas Calientes a la ciudadela?',
          'Como subo de Aguas Calientes à cidadela?',
        ),
        t(
          'By bus, about 25 minutes, or on foot, between 1.5 and 2 hours.',
          'En bus, unos 25 minutos, o a pie, entre 1.5 y 2 horas.',
          'De ônibus, uns 25 minutos, ou a pé, entre 1,5 e 2 horas.',
        ),
      ],
      [
        t('How long can I stay inside?', '¿Cuánto tiempo puedo quedarme?', 'Quanto tempo posso ficar?'),
        t(
          'About 2.5 hours from the entry time printed on your ticket, accompanied by a guide.',
          'Unas 2.5 horas desde la hora de ingreso que indica su entrada, con un guía.',
          'Cerca de 2,5 horas a partir do horário de entrada indicado no ingresso, com um guia.',
        ),
      ],
    ],
  },
  {
    key: 'altitude',
    cluster: 'cusco',
    topics: ['cusco', 'trekking', 'adventure'],
    slug: t('altitude-sickness-in-cusco', 'mal-de-altura-en-cusco', 'mal-de-altitude-em-cusco'),
    image: 'cuscoView',
    publishedAt: '2026-09-30',
    title: t(
      'Altitude sickness in Cusco: how to acclimatize',
      'Mal de altura en Cusco: cómo aclimatarse',
      'Mal de altitude em Cusco: como se aclimatar',
    ),
    excerpt: t(
      'Cusco is above 3,300 m. Plan your first days so your body can adapt.',
      'Cusco está a más de 3300 m. Planifique los primeros días para que su cuerpo se adapte.',
      'Cusco está a mais de 3.300 m. Planeje os primeiros dias para que seu corpo se adapte.',
    ),
    intro: t(
      'Altitude sickness, known in Peru as soroche, can appear when you climb quickly to a high place. Not everyone feels it, and neither age nor fitness tells you who will.',
      'El mal de altura, o soroche, puede aparecer al subir rápido a un lugar elevado. No todos lo sienten, y ni la edad ni la condición física permiten saber quién lo sentirá.',
      'O mal de altitude, conhecido no Peru como soroche, pode aparecer ao subir rápido a um lugar elevado. Nem todos sentem, e nem a idade nem a condição física permitem saber quem sentirá.',
    ),
    sections: [
      {
        heading: t('What it feels like', 'Qué se siente', 'O que se sente'),
        body: t(
          'The most common signs are headache, tiredness, dizziness, nausea or loss of appetite, usually in the first hours or days.',
          'Lo más común es dolor de cabeza, cansancio, mareo, náuseas o falta de apetito, por lo general en las primeras horas o días.',
          'O mais comum é dor de cabeça, cansaço, tontura, náusea ou falta de apetite, em geral nas primeiras horas ou dias.',
        ),
      },
      {
        heading: t('Your first days', 'Sus primeros días', 'Seus primeiros dias'),
        list: [
          t('Rest when you arrive at the hotel', 'Descanse al llegar al hotel', 'Descanse ao chegar ao hotel'),
          t(
            'Drink enough water and eat moderately',
            'Tome suficiente agua y coma con moderación',
            'Beba água suficiente e coma com moderação',
          ),
          t(
            'Start with short walks around the city',
            'Empiece con paseos cortos por la ciudad',
            'Comece com passeios curtos pela cidade',
          ),
          t(
            'Leave [treks](trekking) and higher excursions for later',
            'Deje las [caminatas](trekking) y excursiones más altas para después',
            'Deixe as [trilhas](trekking) e excursões mais altas para depois',
          ),
        ],
      },
      {
        heading: t('When to seek medical help', 'Cuándo buscar atención médica', 'Quando procurar atendimento médico'),
        body: t(
          'If you have trouble breathing at rest, confusion, loss of balance or get worse quickly, stop the trip and seek medical help right away.',
          'Si le cuesta respirar en reposo, siente confusión, pierde el equilibrio o empeora rápido, detenga el viaje y busque atención médica de inmediato.',
          'Se tiver dificuldade para respirar em repouso, confusão, perda de equilíbrio ou piorar rápido, interrompa a viagem e procure atendimento médico imediatamente.',
        ),
      },
    ],
    questions: [
      [
        t(
          'Should I see a doctor before traveling?',
          '¿Debo consultar a un médico antes de viajar?',
          'Devo consultar um médico antes de viajar?',
        ),
        t(
          'Yes, if you have a medical condition, are pregnant or take regular medication.',
          'Sí, si tiene alguna enfermedad, está embarazada o toma medicación regular.',
          'Sim, se tiver alguma doença, estiver grávida ou tomar medicação regular.',
        ),
      ],
    ],
  },
  {
    key: 'salkantay-or-inca-trail',
    topics: ['trekking', 'salkantay', 'inca-trail'],
    slug: t('salkantay-or-inca-trail', 'salkantay-o-camino-inca', 'salkantay-ou-trilha-inca'),
    image: 'salkantayView',
    cover: 'salkantayWide',
    publishedAt: '2025-01-03',
    title: t(
      'Salkantay or Inca Trail: which one to choose?',
      'Salkantay o Camino Inca: ¿cuál elegir?',
      'Salkantay ou Trilha Inca: qual escolher?',
    ),
    excerpt: t(
      'Snow peaks or Inca sites: the two great walks to Machu Picchu, compared.',
      'Nevados o sitios incas: las dos grandes caminatas a Machu Picchu, comparadas.',
      'Nevados ou sítios incas: as duas grandes trilhas a Machu Picchu, comparadas.',
    ),
    intro: t(
      'Both end at [Machu Picchu](machu-picchu) and both ask for good physical condition. The difference is in what you see along the way and how early you need to book.',
      'Las dos terminan en [Machu Picchu](machu-picchu) y las dos piden buena condición física. La diferencia está en lo que se ve en el camino y en cuánto antes hay que reservar.',
      'As duas terminam em [Machu Picchu](machu-picchu) e as duas pedem boa condição física. A diferença está no que se vê no caminho e em quanto antes é preciso reservar.',
    ),
    sections: [
      {
        heading: t('Choose Salkantay if…', 'Elija Salkantay si…', 'Escolha Salkantay se…'),
        body: t(
          'You want snow peaks, valleys and cloud forest in a single trip, with fewer people and a lower cost. It is the more demanding of the two. See our [4-day Salkantay trek](salkantay-4).',
          'Quiere nevados, valles y selva alta en un solo viaje, con menos gente y menor costo. Es la más exigente de las dos. Vea nuestro [Salkantay de 4 días](salkantay-4).',
          'Você quer nevados, vales e floresta em uma só viagem, com menos gente e menor custo. É a mais exigente das duas. Veja nosso [Salkantay de 4 dias](salkantay-4).',
        ),
      },
      {
        heading: t('Choose the Inca Trail if…', 'Elija el Camino Inca si…', 'Escolha a Trilha Inca se…'),
        body: t(
          'You are drawn to history: the path crosses several archaeological sites before reaching the citadel. Permits are limited, so book months ahead. See our [2-day Inca Trail](inca-trail-2).',
          'Le atrae la historia: el camino cruza varios sitios arqueológicos antes de llegar a la ciudadela. Los permisos son limitados, así que reserve con meses. Vea nuestro [Camino Inca de 2 días](inca-trail-2).',
          'Você se interessa por história: o caminho cruza vários sítios arqueológicos antes de chegar à cidadela. As permissões são limitadas, então reserve com meses. Veja nossa [Trilha Inca de 2 dias](inca-trail-2).',
        ),
      },
    ],
    table: {
      heading: t('Side by side', 'Frente a frente', 'Lado a lado'),
      columns: [
        t('Feature', 'Característica', 'Característica'),
        t('Salkantay', 'Salkantay', 'Salkantay'),
        t('Inca Trail', 'Camino Inca', 'Trilha Inca'),
      ],
      rows: [
        [
          t('Duration', 'Duración', 'Duração'),
          t('4 or 5 days', '4 o 5 días', '4 ou 5 dias'),
          t('4 days, or 2 in the short version', '4 días, o 2 en la versión corta', '4 dias, ou 2 na versão curta'),
        ],
        [
          t('Difficulty', 'Dificultad', 'Dificuldade'),
          t('High', 'Alta', 'Alta'),
          t('Moderate', 'Moderada', 'Moderada'),
        ],
        [
          t('Maximum altitude', 'Altitud máxima', 'Altitude máxima'),
          t('Over 4,600 m', 'Más de 4600 m', 'Mais de 4.600 m'),
          t('About 4,200 m', 'Unos 4200 m', 'Cerca de 4.200 m'),
        ],
        [
          t('Landscape', 'Paisaje', 'Paisagem'),
          t('Snow peaks and cloud forest', 'Nevados y selva alta', 'Nevados e floresta nublada'),
          t('Inca sites and terraces', 'Sitios incas y andenes', 'Sítios incas e terraços'),
        ],
        [
          t('Booking', 'Reserva', 'Reserva'),
          t('More flexible', 'Más flexible', 'Mais flexível'),
          t('Months ahead', 'Con meses de anticipación', 'Com meses de antecedência'),
        ],
      ],
    },
    questions: [
      [
        t(
          'Does the Inca Trail ever close?',
          '¿El Camino Inca cierra alguna vez?',
          'A Trilha Inca fecha em algum período?',
        ),
        t(
          'Yes, every February for maintenance.',
          'Sí, cada febrero por mantenimiento.',
          'Sim, todo mês de fevereiro para manutenção.',
        ),
      ],
    ],
  },
]

export const guideKeys = guides.map(guide => guide.key)

export function guidePages(p: Localize, comments: SeedBlock): SeedPage[] {
  return guides.map((guide, index) => ({
    key: guide.key,
    template: 'blog',
    category: 'blog',
    topics: guide.topics,
    image: guide.image,
    publishedAt: guide.publishedAt,
    title: p(guide.title),
    slug: p(guide.slug),
    excerpt: p(guide.excerpt),
    blocks: [
      { blockType: 'hero', image: guide.cover ?? guide.image, heading: p(guide.title), buttons: [] },
      {
        blockType: 'rich-text',
        body: [
          p(guide.intro),
          ...guide.sections.flatMap(({ heading, body, list }) => [
            { heading: p(heading) },
            ...(body ? [p(body)] : []),
            ...(list ? [{ list: list.map(p) }] : []),
          ]),
          ...(guide.cluster ? [p(pillarNotes[guide.cluster])] : []),
        ],
      },
      ...(guide.table
        ? [
            {
              blockType: 'table' as const,
              heading: p(guide.table.heading),
              caption: p(guide.title),
              columns: guide.table.columns.map(item => text(p(item))),
              rows: guide.table.rows.map(cells => ({ cells: cells.map(p).join('\n') })),
            },
          ]
        : []),
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: guide.questions.map(([question, answer]) => ({ question: p(question), answer: p(answer) })),
      },
      {
        blockType: 'cta',
        // Otra foto que la de la portada, para no repetirla en la misma página.
        image: guide.image === 'citadelMist' ? 'salkantayWide' : 'citadelMist',
        heading: p(
          t('Ready to plan your trip?', '¿Listo para planificar su viaje?', 'Pronto para planejar sua viagem?'),
        ),
        button: {
          label: p(t('View tours', 'Ver tours', 'Ver passeios')),
          url: guide.cluster ? tourHubUrl(p, guide.cluster) : sectionUrl(p, 'tours'),
        },
      },
      comments,
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'carousel',
        heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')),
        pages: [1, 2].map(step => guides[(index + step) % guides.length].key),
      },
      toursBlock(p),
    ],
  }))
}
