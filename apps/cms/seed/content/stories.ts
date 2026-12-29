import type { ImageKey } from './images.ts'
import { sectionUrl } from './sections.ts'
import { t, type Localize, type SeedBlock, type SeedPage, type T } from './types.ts'

type Story = {
  key: string
  slug: T
  image: ImageKey
  /** Foto de grupo o apaisada: encabeza el artículo y la principal pasa a su interior. */
  photo?: ImageKey
  publishedAt: string
  title: T
  excerpt: T
  opening: T[]
  heading: T
  closing: T[]
}

/** Lo que la empresa ya hizo por la comunidad y el ambiente, según lo publicado en su web actual. */
const stories: Story[] = [
  {
    key: 'million-trees',
    slug: t('one-million-trees-machu-picchu', 'un-millon-de-arboles-machu-picchu', 'um-milhao-de-arvores-machu-picchu'),
    image: 'treesPlanting',
    photo: 'treesCrew',
    publishedAt: '2024-02-21',
    title: t(
      'One million trees for Machu Picchu',
      'Un millón de árboles para Machu Picchu',
      'Um milhão de árvores para Machu Picchu',
    ),
    excerpt: t(
      'More than 150 people planted native tara trees in Choquelluska, inside the Machu Picchu sanctuary. We were there.',
      'Más de 150 personas plantamos taras nativas en Choquelluska, dentro del santuario de Machu Picchu.',
      'Mais de 150 pessoas plantaram taras nativas em Choquelluska, dentro do santuário de Machu Picchu. Nós estávamos lá.',
    ),
    opening: [
      t(
        'On February 2, 2024 we joined the campaign to plant one million trees in Machu Picchu, led by Sernanp, the Peruvian service for protected natural areas, and the Ministry of the Environment.',
        'El 2 de febrero de 2024 nos sumamos a la campaña para plantar un millón de árboles en Machu Picchu, liderada por el Sernanp y el Ministerio del Ambiente.',
        'Em 2 de fevereiro de 2024 participamos da campanha para plantar um milhão de árvores em Machu Picchu, liderada pelo Sernanp, o serviço peruano de áreas naturais protegidas, e pelo Ministério do Meio Ambiente.',
      ),
      t(
        'The day took place in Choquelluska, with travel agencies from the Inca Trail network, guides, volunteers, the local community and the sanctuary team.',
        'La jornada fue en Choquelluska, junto a agencias de la Red de Caminos Inca, guías, voluntarios, la comunidad local y el equipo del santuario.',
        'A jornada foi em Choquelluska, com agências da rede de Trilhas Incas, guias, voluntários, a comunidade local e a equipe do santuário.',
      ),
    ],
    heading: t('Why tara', 'Por qué la tara', 'Por que a tara'),
    closing: [
      t(
        'Tara is a native species. Planting it helps protect the soil, prevent erosion and keep the moisture that local plants and animals need.',
        'La tara es una especie nativa. Plantarla ayuda a proteger el suelo, evitar la erosión y mantener la humedad que necesitan la flora y la fauna del lugar.',
        'A tara é uma espécie nativa. Plantá-la ajuda a proteger o solo, evitar a erosão e manter a umidade de que a flora e a fauna locais precisam.',
      ),
    ],
  },
  {
    key: 'piscacucho-reforestation',
    slug: t('reforestation-piscacucho', 'reforestacion-piscacucho', 'reflorestamento-piscacucho'),
    image: 'piscacuchoStaff',
    photo: 'piscacuchoPlanting',
    publishedAt: '2025-02-24',
    title: t(
      'Reforestation where the Inca Trail begins',
      'Reforestación donde empieza el Camino Inca',
      'Reflorestamento onde começa a Trilha Inca',
    ),
    excerpt: t(
      'Around 1,500 native trees in Piscacucho, on land hit by forest fires.',
      'Cerca de 1500 árboles nativos en Piscacucho, en tierras golpeadas por incendios forestales.',
      'Cerca de 1.500 árvores nativas em Piscacucho, em terras atingidas por incêndios florestais.',
    ),
    opening: [
      t(
        'Piscacucho, in the province of Urubamba, is one of the starting points of the Inca Trail. It hosted the 2024-2025 reforestation campaign, led by Sernanp with travel agencies and local residents.',
        'Piscacucho, en la provincia de Urubamba, es uno de los puntos de inicio del Camino Inca. Allí se hizo la campaña de reforestación 2024-2025, liderada por el Sernanp con agencias de turismo y pobladores.',
        'Piscacucho, na província de Urubamba, é um dos pontos de partida da Trilha Inca. Ali foi feita a campanha de reflorestamento 2024-2025, liderada pelo Sernanp com agências de turismo e moradores.',
      ),
      t(
        'Each agency planted about 50 native trees, some 1,500 in total.',
        'Cada agencia plantó alrededor de 50 árboles nativos, unos 1500 en total.',
        'Cada agência plantou cerca de 50 árvores nativas, umas 1.500 no total.',
      ),
    ],
    heading: t('Recovering what the fire took', 'Recuperar lo que se llevó el fuego', 'Recuperar o que o fogo levou'),
    closing: [
      t(
        'The trees went to communities that suffered serious damage from forest fires in previous years. The campaign is part of a larger goal: reforesting 11,000 hectares in protected natural areas of Cusco.',
        'Los árboles se plantaron en comunidades que sufrieron daños graves por incendios forestales en años anteriores. La campaña es parte de una meta mayor: reforestar 11 000 hectáreas en áreas naturales protegidas de Cusco.',
        'As árvores foram plantadas em comunidades que sofreram danos graves com incêndios florestais em anos anteriores. A campanha faz parte de uma meta maior: reflorestar 11.000 hectares em áreas naturais protegidas de Cusco.',
      ),
    ],
  },
  {
    key: 'tara-care',
    slug: t('caring-for-tara-trees', 'cuidado-de-las-taras', 'cuidado-das-taras'),
    image: 'taraCare',
    photo: 'taraCrew',
    publishedAt: '2024-06-11',
    title: t('We went back to care for the trees', 'Volvimos a cuidar los árboles', 'Voltamos para cuidar das árvores'),
    excerpt: t(
      'Four months after planting: weeding, watering and repairs in the sanctuary.',
      'Cuatro meses después de plantar: deshierbe, riego y arreglos en el santuario.',
      'Quatro meses depois do plantio: capina, rega e reparos no santuário.',
    ),
    opening: [
      t(
        'Planting is only the beginning. On June 6, 2024 we returned to the Machu Picchu sanctuary with other Inca Trail agencies to look after the tara trees planted in February.',
        'Plantar es solo el comienzo. El 6 de junio de 2024 volvimos al santuario de Machu Picchu con otras agencias del Camino Inca para cuidar las taras plantadas en febrero.',
        'Plantar é só o começo. Em 6 de junho de 2024 voltamos ao santuário de Machu Picchu com outras agências da Trilha Inca para cuidar das taras plantadas em fevereiro.',
      ),
    ],
    heading: t('What we did', 'Qué hicimos', 'O que fizemos'),
    closing: [
      t(
        'We weeded, watered and repaired the planting holes. This keeps the plant cover alive, which holds the soil and gives shelter to local wildlife.',
        'Deshierbamos, regamos y arreglamos los hoyos de plantación. Así se mantiene viva la cobertura vegetal, que sujeta el suelo y da refugio a la fauna del lugar.',
        'Capinamos, regamos e reparamos as covas de plantio. Assim se mantém viva a cobertura vegetal, que segura o solo e dá abrigo à fauna local.',
      ),
    ],
  },
  {
    key: 'zurite-garden',
    slug: t('native-plant-garden-zurite', 'jardin-de-plantas-nativas-zurite', 'jardim-de-plantas-nativas-zurite'),
    image: 'environment',
    publishedAt: '2022-05-14',
    title: t(
      'A garden of native plants in Zurite',
      'Un jardín de plantas nativas en Zurite',
      'Um jardim de plantas nativas em Zurite',
    ),
    excerpt: t(
      'A living sample of Andean flora, to conserve it and to learn from it.',
      'Una muestra viva de la flora andina, para conservarla y aprender de ella.',
      'Uma amostra viva da flora andina, para conservá-la e aprender com ela.',
    ),
    opening: [
      t(
        'In Zurite we promote a botanical garden of native plants. It has farming areas and others for experimenting with, conserving and improving Andean species.',
        'En Zurite impulsamos un jardín botánico de plantas nativas. Tiene áreas agrícolas y otras para experimentar, conservar y mejorar especies andinas.',
        'Em Zurite promovemos um jardim botânico de plantas nativas. Tem áreas agrícolas e outras para experimentar, conservar e melhorar espécies andinas.',
      ),
    ],
    heading: t('Plants and knowledge', 'Plantas y saberes', 'Plantas e saberes'),
    closing: [
      t(
        'The use of medicinal plants in Peru is as old as Andean culture. Conserving the species also conserves the knowledge of those who grow and use them.',
        'El uso de plantas medicinales en el Perú es tan antiguo como la cultura andina. Conservar las especies es conservar también el saber de quienes las cultivan y las usan.',
        'O uso de plantas medicinais no Peru é tão antigo quanto a cultura andina. Conservar as espécies é conservar também o saber de quem as cultiva e usa.',
      ),
    ],
  },
  {
    key: 'rural-housing',
    slug: t('improved-rural-housing', 'vivienda-rural-mejorada', 'moradia-rural-melhorada'),
    image: 'community',
    publishedAt: '2022-05-14',
    title: t(
      'Homes that open their doors to travelers',
      'Casas que abren sus puertas al viajero',
      'Casas que abrem suas portas ao viajante',
    ),
    excerpt: t(
      'Since 2004, Andean families host travelers and improve their homes with what they earn.',
      'Desde 2004, familias andinas alojan viajeros y mejoran sus viviendas con lo que ganan.',
      'Desde 2004, famílias andinas hospedam viajantes e melhoram suas casas com o que ganham.',
    ),
    opening: [
      t(
        'Since 2004 we have worked with the Patronato de Cultura Machupicchu and Andean communities so that families can host travelers at home, in the heights of the Sacred Valley and on the shores of Lake Titicaca.',
        'Desde 2004 trabajamos con el Patronato de Cultura Machupicchu y comunidades andinas para que las familias reciban viajeros en su casa, en las alturas del Valle Sagrado y a orillas del lago Titicaca.',
        'Desde 2004 trabalhamos com o Patronato de Cultura Machupicchu e comunidades andinas para que as famílias recebam viajantes em casa, nas alturas do Vale Sagrado e às margens do lago Titicaca.',
      ),
    ],
    heading: t(
      'The benefit stays in the community',
      'El beneficio se queda en la comunidad',
      'O benefício fica na comunidade',
    ),
    closing: [
      t(
        'Tourism complements farming, herding and crafts; it does not replace them. What families earn helps them improve their living conditions.',
        'El turismo complementa la agricultura, el pastoreo y la artesanía; no los reemplaza. Lo que ganan las familias les ayuda a mejorar sus condiciones de vida.',
        'O turismo complementa a agricultura, o pastoreio e o artesanato; não os substitui. O que as famílias ganham ajuda a melhorar suas condições de vida.',
      ),
    ],
  },
]

/** Los mismos artículos, resumidos para la sección de la portada. */
export const storyItems = (p: Localize) =>
  stories.map(story => ({
    title: p(story.title),
    text: p(story.excerpt),
    image: story.image,
    link: {
      label: p(t('Read the story', 'Leer la historia', 'Ler a história')),
      url: `${sectionUrl(p, 'responsible')}${p(story.slug)}/`,
    },
  }))

export function storyPages(p: Localize, comments: SeedBlock): SeedPage[] {
  return stories.map((story, index) => ({
    key: story.key,
    template: 'blog',
    category: 'commitments',
    image: story.image,
    publishedAt: story.publishedAt,
    title: p(story.title),
    slug: p(story.slug),
    excerpt: p(story.excerpt),
    blocks: [
      { blockType: 'hero', image: story.photo ?? story.image, heading: p(story.title), buttons: [] },
      { blockType: 'rich-text', body: story.opening.map(p) },
      ...(story.photo ? [{ blockType: 'image' as const, image: story.image }] : []),
      { blockType: 'rich-text', body: [{ heading: p(story.heading) }, ...story.closing.map(p)] },
      comments,
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'carousel',
        heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')),
        pages: [1, 2].map(step => stories[(index + step) % stories.length].key),
      },
    ],
  }))
}
