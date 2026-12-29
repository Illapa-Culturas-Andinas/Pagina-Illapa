import type { ImageKey } from './images.ts'
import type { Shared } from './shared.ts'
import { t, type Localize, type SeedBlock, type SeedContent, type SeedPage, type T } from './types.ts'

/**
 * Pilar «Experiencias»: una página por forma de viajar. Los tours y las guías la llevan como tema
 * y aparecen solos; los destinos se eligen aquí. Cada tour sigue viviendo en su propia dirección.
 */
type Experience = {
  key: string
  image: ImageKey
  /** Nombre corto, para el menú y los temas relacionados. */
  label: T
  title: T
  slug: T
  excerpt: T
  heading: T
  question: T
  answer: T[]
  facts: [label: T, value: T][]
  places: string[]
  questions: [question: T, answer: T][]
}

const length = t('Length', 'Duración', 'Duração')
const season = t('Best season', 'Mejor época', 'Melhor época')
const effort = t('Physical effort', 'Esfuerzo físico', 'Esforço físico')
const altitude = t('Altitude', 'Altitud', 'Altitude')
const dry = t('April to October', 'De abril a octubre', 'De abril a outubro')

const experiences: Experience[] = [
  {
    key: 'trekking',
    image: 'salkantayWide',
    label: t('Trekking tours', 'Tours de trekking', 'Passeios de trekking'),
    title: t('Trekking in Peru', 'Trekking en el Perú', 'Trekking no Peru'),
    slug: t('trekking', 'trekking', 'trekking'),
    excerpt: t(
      'The Inca Trail, Salkantay, Choquequirao and Ausangate: which route to choose and when to walk it.',
      'Camino Inca, Salkantay, Choquequirao y Ausangate: qué ruta elegir y cuándo caminarla.',
      'Trilha Inca, Salkantay, Choquequirao e Ausangate: qual rota escolher e quando percorrê-la.',
    ),
    heading: t(
      'Trekking in Peru: the great walks of Cusco',
      'Trekking en el Perú: las grandes caminatas de Cusco',
      'Trekking no Peru: as grandes trilhas de Cusco',
    ),
    question: t('Which trek should you choose?', '¿Qué caminata elegir?', 'Qual trilha escolher?'),
    answer: [
      t(
        'With little time, the [2-day Inca Trail](inca-trail-2) reaches Machu Picchu on foot. For snow peaks, [Salkantay in 4 days](salkantay-4). For an Inca city almost to yourself, [Choquequirao](choquequirao-4). And for high mountains away from everything, [Ausangate in 6 days](ausangate-6).',
        'Con poco tiempo, el [Camino Inca de 2 días](inca-trail-2) llega a pie a Machu Picchu. Para ver nevados, [Salkantay en 4 días](salkantay-4). Para una ciudad inca casi sin gente, [Choquequirao](choquequirao-4). Y para alta montaña lejos de todo, [Ausangate en 6 días](ausangate-6).',
        'Com pouco tempo, a [Trilha Inca de 2 dias](inca-trail-2) chega a pé a Machu Picchu. Para ver nevados, [Salkantay em 4 dias](salkantay-4). Para uma cidade inca quase sem gente, [Choquequirao](choquequirao-4). E para alta montanha longe de tudo, [Ausangate em 6 dias](ausangate-6).',
      ),
      t(
        'Undecided between the two classics? Read [Salkantay or Inca Trail](salkantay-or-inca-trail). Before any of them, spend a couple of days [acclimatizing in Cusco](altitude).',
        '¿Duda entre las dos clásicas? Lea [Salkantay o Camino Inca](salkantay-or-inca-trail). Antes de cualquiera, dedique un par de días a [aclimatarse en Cusco](altitude).',
        'Em dúvida entre as duas clássicas? Leia [Salkantay ou Trilha Inca](salkantay-or-inca-trail). Antes de qualquer uma, reserve uns dois dias para [se aclimatar em Cusco](altitude).',
      ),
    ],
    facts: [
      [length, t('2 to 6 days', 'De 2 a 6 días', 'De 2 a 6 dias')],
      [season, dry],
      [effort, t('Moderate to high', 'De moderado a alto', 'De moderado a alto')],
      [altitude, t('Passes above 4,000 m', 'Pasos a más de 4000 m', 'Passos acima de 4.000 m')],
    ],
    places: ['inca-trail', 'salkantay', 'choquequirao', 'ausangate'],
    questions: [
      [
        t(
          'Do I need to book far ahead?',
          '¿Hay que reservar con mucha anticipación?',
          'É preciso reservar com muita antecedência?',
        ),
        t(
          'For the Inca Trail, yes: permits are limited and it closes every February. The other routes are more flexible.',
          'Para el Camino Inca, sí: los permisos son limitados y cierra cada febrero. Las demás rutas son más flexibles.',
          'Para a Trilha Inca, sim: as permissões são limitadas e ela fecha todo mês de fevereiro. As outras rotas são mais flexíveis.',
        ),
      ],
    ],
  },
  {
    key: 'cultural',
    image: 'moray',
    label: t('Cultural tours', 'Tours culturales', 'Passeios culturais'),
    title: t('Cultural tourism in Peru', 'Turismo cultural en el Perú', 'Turismo cultural no Peru'),
    slug: t('cultural-tours', 'turismo-cultural', 'turismo-cultural'),
    excerpt: t(
      'Inca cities, markets, salt mines and living traditions, with the people who keep them.',
      'Ciudades incas, mercados, salineras y tradiciones vivas, con quienes las mantienen.',
      'Cidades incas, mercados, salinas e tradições vivas, com quem as mantém.',
    ),
    heading: t(
      'Cultural tourism in Peru: living Andean traditions',
      'Turismo cultural en el Perú: tradiciones andinas vivas',
      'Turismo cultural no Peru: tradições andinas vivas',
    ),
    question: t(
      'What does a cultural trip include?',
      '¿Qué incluye un viaje cultural?',
      'O que inclui uma viagem cultural?',
    ),
    answer: [
      t(
        'The base is [Cusco](cusco), the [Sacred Valley](sacred-valley) and [Machu Picchu](machu-picchu): temples, the Pisac market, the Maras salt mines and the terraces of Moray. [Cusco in 7 days](cusco-7) covers them at an easy pace and ends with a workshop alongside a local artisan.',
        'La base es [Cusco](cusco), el [Valle Sagrado](sacred-valley) y [Machu Picchu](machu-picchu): templos, el mercado de Pisac, las salineras de Maras y los andenes de Moray. [Cusco en 7 días](cusco-7) los recorre con calma y termina con un taller junto a un artesano local.',
        'A base é [Cusco](cusco), o [Vale Sagrado](sacred-valley) e [Machu Picchu](machu-picchu): templos, o mercado de Pisac, as salinas de Maras e os terraços de Moray. [Cusco em 7 dias](cusco-7) os percorre com calma e termina com uma oficina ao lado de um artesão local.',
      ),
      t(
        'With more time, [Peru in 12 days](peru-12) adds Lima and the southern coast. See [the best months to visit Machu Picchu](best-time) before choosing your dates.',
        'Con más tiempo, [Perú en 12 días](peru-12) suma Lima y la costa sur. Vea [los mejores meses para visitar Machu Picchu](best-time) antes de elegir sus fechas.',
        'Com mais tempo, [Peru em 12 dias](peru-12) acrescenta Lima e a costa sul. Veja [os melhores meses para visitar Machu Picchu](best-time) antes de escolher suas datas.',
      ),
    ],
    facts: [
      [length, t('6 to 12 days', 'De 6 a 12 días', 'De 6 a 12 dias')],
      [
        season,
        t(
          'All year; drier from April to October',
          'Todo el año; más seco de abril a octubre',
          'O ano todo; mais seco de abril a outubro',
        ),
      ],
      [effort, t('Low to moderate', 'De bajo a moderado', 'De baixo a moderado')],
      [
        altitude,
        t(
          '2,430 to 3,400 m in the main sites',
          'De 2430 a 3400 m en los lugares principales',
          'De 2.430 a 3.400 m nos lugares principais',
        ),
      ],
    ],
    places: ['cusco', 'sacred-valley', 'machu-picchu', 'puno'],
    questions: [
      [
        t(
          'Is it suitable if I do not hike?',
          '¿Es adecuado si no hago caminatas?',
          'É adequado se eu não faço trilhas?',
        ),
        t(
          'Yes. Visits are on foot but short. If the itinerary includes Rainbow Mountain, ask us for an alternative that day.',
          'Sí. Las visitas son a pie, pero cortas. Si el itinerario incluye la Montaña de Colores, consúltenos una alternativa para ese día.',
          'Sim. As visitas são a pé, mas curtas. Se o itinerário incluir a Montanha Colorida, consulte-nos sobre uma alternativa para esse dia.',
        ),
      ],
    ],
  },
  {
    key: 'adventure',
    image: 'ausangateTrek',
    label: t('Adventure tours', 'Tours de aventura', 'Passeios de aventura'),
    title: t('Adventure travel in Peru', 'Turismo de aventura en el Perú', 'Turismo de aventura no Peru'),
    slug: t('adventure', 'aventura', 'aventura'),
    excerpt: t(
      'Glacial lakes, colored mountains and coastal dunes for those who want more than ruins.',
      'Lagunas glaciares, montañas de colores y dunas costeras para quien busca algo más que ruinas.',
      'Lagoas glaciais, montanhas coloridas e dunas costeiras para quem busca mais do que ruínas.',
    ),
    heading: t(
      'Adventure travel in Peru: from the dunes to the glaciers',
      'Turismo de aventura en el Perú: de las dunas a los glaciares',
      'Turismo de aventura no Peru: das dunas às geleiras',
    ),
    question: t(
      'Where to go for adventure in Peru?',
      '¿A dónde ir de aventura en el Perú?',
      'Aonde ir em busca de aventura no Peru?',
    ),
    answer: [
      t(
        'In the Andes, [Rainbow Mountain](rainbow-mountain), [Humantay Lake](humantay) and the high route of [Ausangate](ausangate). On the coast, the dunes of [Huacachina](huacachina) and the wildlife of [Paracas](paracas).',
        'En los Andes, la [Montaña de Colores](rainbow-mountain), la [Laguna Humantay](humantay) y la ruta alta del [Ausangate](ausangate). En la costa, las dunas de [Huacachina](huacachina) y la fauna de [Paracas](paracas).',
        'Nos Andes, a [Montanha Colorida](rainbow-mountain), a [Lagoa Humantay](humantay) e a rota alta do [Ausangate](ausangate). Na costa, as dunas de [Huacachina](huacachina) e a fauna de [Paracas](paracas).',
      ),
      t(
        '[Peru in 12 days](peru-12) joins the coast and the mountains; [Ausangate in 6 days](ausangate-6) stays in the high Andes. If you prefer to walk several days in a row, see our [trekking routes](trekking).',
        '[Perú en 12 días](peru-12) une costa y montaña; [Ausangate en 6 días](ausangate-6) se queda en los Andes altos. Si prefiere caminar varios días seguidos, vea nuestras [rutas de trekking](trekking).',
        '[Peru em 12 dias](peru-12) une costa e montanha; [Ausangate em 6 dias](ausangate-6) fica nos Andes altos. Se prefere caminhar vários dias seguidos, veja nossas [rotas de trekking](trekking).',
      ),
    ],
    facts: [
      [length, t('4 to 12 days', 'De 4 a 12 días', 'De 4 a 12 dias')],
      [season, dry],
      [effort, t('Moderate to high', 'De moderado a alto', 'De moderado a alto')],
      [
        altitude,
        t('From sea level to above 5,000 m', 'Del nivel del mar a más de 5000 m', 'Do nível do mar a mais de 5.000 m'),
      ],
    ],
    places: ['rainbow-mountain', 'humantay', 'ausangate', 'huacachina', 'paracas'],
    questions: [
      [
        t(
          'Do I need to be in very good shape?',
          '¿Necesito muy buena condición física?',
          'Preciso de ótima condição física?',
        ),
        t(
          'It depends on the place. On the coast, no. Above 4,000 m you do need to be acclimatized and used to walking uphill.',
          'Depende del lugar. En la costa, no. Por encima de los 4000 m sí conviene estar aclimatado y acostumbrado a caminar cuesta arriba.',
          'Depende do lugar. Na costa, não. Acima de 4.000 m, sim, convém estar aclimatado e acostumado a caminhar em subida.',
        ),
      ],
    ],
  },
]

/** Qué experiencias se viven en cada destino: enlaza de vuelta las páginas de destino. */
const byPlace: Record<string, string[]> = {
  cusco: ['cultural', 'trekking', 'adventure'],
  'machu-picchu': ['cultural', 'trekking'],
  'sacred-valley': ['cultural', 'adventure'],
  puno: ['cultural', 'adventure'],
  arequipa: ['cultural', 'adventure'],
  'inca-trail': ['trekking', 'cultural'],
  choquequirao: ['trekking', 'cultural'],
}

export const experiencesBlock = (p: Localize, place: string): SeedBlock => ({
  blockType: 'page-cards',
  style: 'posts',
  layout: 'grid',
  kicker: p(t('Experiences', 'Experiencias', 'Experiências')),
  heading: p(t('Ways to travel', 'Formas de viajar', 'Formas de viajar')),
  pages: byPlace[place] ?? ['adventure', 'trekking'],
})

/** Guías de viaje que hablan de la página actual. */
export const guidesBlock = (p: Localize): SeedBlock => ({
  blockType: 'page-cards',
  source: 'auto',
  autoFrom: 'related',
  autoTemplate: 'blog',
  style: 'posts',
  layout: 'carousel',
  kicker: p(t('Travel guide', 'Guía de viaje', 'Guia de viagem')),
  heading: p(t('Before you go', 'Antes de viajar', 'Antes de viajar')),
})

/** Tours que comparten destino o experiencia con la página actual: el paso hacia la cotización. */
export const toursBlock = (p: Localize): SeedBlock => ({
  blockType: 'page-cards',
  source: 'auto',
  autoFrom: 'related',
  autoTemplate: 'tour',
  autoLimit: 4,
  style: 'tours',
  layout: 'carousel',
  kicker: p(t('Peru tours', 'Tours en el Perú', 'Passeios no Peru')),
  heading: p(t('Turn it into a trip', 'Conviértalo en un viaje', 'Transforme em viagem')),
})

export const experienceLabels = (p: Localize) =>
  experiences.map(({ key, label }) => ({ label: p(label), category: key }))

export const experienceCategories = (p: Localize): SeedContent['categories'] =>
  experiences.map(item => ({
    key: item.key,
    title: p(item.label),
    slug: p(item.slug),
    parent: 'experiences',
    image: item.image,
  }))

export const experienceHubs = (p: Localize, common: Shared): SeedPage[] =>
  experiences.map(item => ({
    key: item.key,
    template: 'experience',
    category: item.key,
    categoryIndex: true,
    image: item.image,
    title: p(item.title),
    slug: p(item.slug),
    excerpt: p(item.excerpt),
    blocks: [
      {
        blockType: 'hero',
        image: item.image,
        heading: p(item.heading),
        text: p(item.excerpt),
        buttons: [
          { label: p(t('Request a quote', 'Solicitar cotización', 'Solicitar cotação')), url: common.whatsapp },
        ],
      },
      {
        blockType: 'rich-text',
        kicker: p(t('In short', 'En breve', 'Em resumo')),
        heading: p(item.question),
        body: item.answer.map(p),
      },
      {
        blockType: 'data-list',
        heading: p(t('At a glance', 'De un vistazo', 'Em resumo')),
        items: item.facts.map(([label, value]) => ({ label: p(label), value: p(value) })),
      },
      {
        ...toursBlock(p),
        autoLimit: 8,
        layout: 'grid',
        heading: p(t('Choose your trip', 'Elija su viaje', 'Escolha sua viagem')),
      },
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'grid',
        kicker: p(t('Destinations', 'Destinos', 'Destinos')),
        heading: p(t('Where to live it', 'Dónde vivirla', 'Onde vivê-la')),
        pages: item.places,
      },
      guidesBlock(p),
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: item.questions.map(([question, answer]) => ({ question: p(question), answer: p(answer) })),
      },
    ],
  }))
