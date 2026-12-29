import { toursBlock } from './experiences.ts'
import { pillarNotes } from './sections.ts'
import { line as text, t, type Localize, type SeedBlock, type SeedPage } from './types.ts'
import type { Shared } from './shared.ts'

/** Formulario de la barra lateral de un artículo. */
export const commentsBlock = (p: Localize): SeedBlock => ({
  blockType: 'contact',
  kicker: p(t('Send us your', 'Envíenos sus', 'Envie-nos seus')),
  heading: p(t('Comments', 'Comentarios', 'Comentários')),
  text: p(
    t(
      'Leave us your answer or, if you have any questions, ask us.',
      'Déjenos su respuesta o, si tiene alguna duda, consúltenos.',
      'Deixe sua resposta ou, se tiver alguma dúvida, pergunte.',
    ),
  ),
})

/** Los dos artículos de la guía de viaje de la demostración. */
export function vistadome(p: Localize, common: Shared): SeedPage {
  const { talk, whatsapp } = common
  const comments = commentsBlock(p)
  const page: SeedPage = {
    key: 'vistadome',
    template: 'blog',
    category: 'blog',
    image: 'blogTrain',
    publishedAt: '2025-05-30',
    title: p(
      t(
        'Vistadome or Expedition: Which Is the Best Option to Reach Machu Picchu?',
        'Vistadome o Expedition: ¿cuál es la mejor opción para llegar a Machu Picchu?',
        'Vistadome ou Expedition: qual é a melhor opção para chegar a Machu Picchu?',
      ),
    ),
    slug: p(t('vistadome-or-expedition', 'vistadome-o-expedition', 'vistadome-ou-expedition')),
    excerpt: p(
      t(
        'Two PeruRail trains connect Cusco with Aguas Calientes. The choice changes the experience.',
        'Dos trenes de PeruRail unen Cusco con Aguas Calientes. La elección cambia la experiencia.',
        'Dois trens da PeruRail ligam Cusco a Aguas Calientes. A escolha muda a experiência.',
      ),
    ),
    blocks: [
      {
        blockType: 'hero',
        image: 'blogTrain',
        heading: p(
          t(
            'Vistadome or Expedition: which train to Machu Picchu?',
            'Vistadome o Expedition: ¿qué tren a Machu Picchu?',
            'Vistadome ou Expedition: qual trem para Machu Picchu?',
          ),
        ),
        buttons: [],
      },
      {
        blockType: 'rich-text',
        body: [
          p(
            t(
              "PeruRail's Vistadome and Expedition trains connect Cusco (or the Sacred Valley) with Aguas Calientes. Both arrive at the same place; what changes is the journey.",
              'Los trenes Vistadome y Expedition de PeruRail unen Cusco (o el Valle Sagrado) con Aguas Calientes. Ambos llegan al mismo lugar; lo que cambia es el viaje.',
              'Os trens Vistadome e Expedition da PeruRail ligam Cusco (ou o Vale Sagrado) a Aguas Calientes. Ambos chegam ao mesmo lugar; o que muda é a viagem.',
            ),
          ),
          {
            heading: p(
              t(
                'Expedition: the affordable option',
                'Expedition: la opción económica',
                'Expedition: a opção econômica',
              ),
            ),
          },
          p(
            t(
              'The most economical PeruRail train, with face-to-face seating, a snack and a drink. One way from about 60 to 80 USD.',
              'El tren más económico de PeruRail, con asientos enfrentados, un snack y una bebida. Ida desde unos 60 a 80 USD.',
              'O trem mais econômico da PeruRail, com assentos frente a frente, um lanche e uma bebida. Ida a partir de cerca de 60 a 80 USD.',
            ),
          ),
          {
            list: [
              t(
                'Panoramic windows, smaller than Vistadome',
                'Ventanas panorámicas, más pequeñas que las del Vistadome',
                'Janelas panorâmicas, menores que as do Vistadome',
              ),
              t('Shared tables', 'Mesas compartidas', 'Mesas compartilhadas'),
              t('Casual atmosphere', 'Ambiente informal', 'Ambiente informal'),
            ].map(p),
          },
        ],
      },
      { blockType: 'image', image: 'blogExpedition', caption: 'PeruRail Expedition' },
      {
        blockType: 'rich-text',
        body: [
          {
            heading: p(
              t(
                'Vistadome: comfort with a panoramic view',
                'Vistadome: comodidad con vista panorámica',
                'Vistadome: conforto com vista panorâmica',
              ),
            ),
          },
          p(
            t(
              'Windows on the ceiling and sides open the view to the Urubamba River and the cloud forest. On board: traditional dance, an alpaca fashion show and gourmet snacks. One way from about 90 to 120 USD.',
              'Ventanas en el techo y los lados abren la vista al río Urubamba y al bosque nuboso. A bordo: danza tradicional, desfile de prendas de alpaca y snacks gourmet. Ida desde unos 90 a 120 USD.',
              'Janelas no teto e nas laterais abrem a vista para o rio Urubamba e a floresta nublada. A bordo: dança tradicional, desfile de peças de alpaca e lanches gourmet. Ida a partir de cerca de 90 a 120 USD.',
            ),
          ),
          {
            list: [
              t(
                'Extra-large windows, including the ceiling',
                'Ventanas extragrandes, también en el techo',
                'Janelas extragrandes, também no teto',
              ),
              t(
                'Every seat faces the scenery',
                'Todos los asientos miran al paisaje',
                'Todos os assentos voltados para a paisagem',
              ),
              t('Gourmet snack and live show', 'Snack gourmet y espectáculo en vivo', 'Lanche gourmet e show ao vivo'),
            ].map(p),
          },
          p(pillarNotes['machu-picchu']),
        ],
      },
      {
        blockType: 'table',
        heading: p(t('Side by side', 'Frente a frente', 'Lado a lado')),
        caption: p(
          t(
            'Expedition and Vistadome compared',
            'Comparación entre Expedition y Vistadome',
            'Comparação entre Expedition e Vistadome',
          ),
        ),
        columns: [p(t('Feature', 'Característica', 'Característica')), 'Expedition', 'Vistadome'].map(text),
        rows: [
          [
            t('Windows', 'Ventanas', 'Janelas'),
            t('Panoramic', 'Panorámicas', 'Panorâmicas'),
            t('Extra-large, also on the ceiling', 'Extragrandes, también en el techo', 'Extragrandes, também no teto'),
          ],
          [
            t('Seats', 'Asientos', 'Assentos'),
            t(
              'Face to face, shared table',
              'Enfrentados, con mesa compartida',
              'Frente a frente, com mesa compartilhada',
            ),
            t('Facing the scenery', 'Orientados al paisaje', 'Voltados para a paisagem'),
          ],
          [
            t('On board', 'A bordo', 'A bordo'),
            t('Snack and drink', 'Snack y bebida', 'Lanche e bebida'),
            t('Gourmet snack and live show', 'Snack gourmet y espectáculo en vivo', 'Lanche gourmet e show ao vivo'),
          ],
          [
            t('One way, approx.', 'Ida, aprox.', 'Ida, aprox.'),
            t('60–80 USD', '60–80 USD', '60–80 USD'),
            t('90–120 USD', '90–120 USD', '90–120 USD'),
          ],
        ].map(cells => ({ cells: cells.map(p).join('\n') })),
      },
      {
        blockType: 'cta',
        image: 'citadelMist',
        heading: p(
          t(
            'Train tickets are included in our Machu Picchu tours',
            'Los boletos de tren están incluidos en nuestros tours a Machu Picchu',
            'As passagens de trem estão incluídas em nossos passeios a Machu Picchu',
          ),
        ),
        button: { label: talk, url: whatsapp },
      },
      comments,
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'carousel',
        heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')),
        pages: ['what-to-bring'],
      },
      toursBlock(p),
    ],
  }
  return page
}

export function whatToBring(p: Localize, common: Shared): SeedPage {
  const { talk, whatsapp } = common
  const comments = commentsBlock(p)
  const page: SeedPage = {
    key: 'what-to-bring',
    template: 'blog',
    category: 'blog',
    image: 'machuPicchu',
    publishedAt: '2025-01-13',
    title: p(t('What to Bring to Machu Picchu?', '¿Qué llevar a Machu Picchu?', 'O que levar para Machu Picchu?')),
    slug: p(t('what-to-bring-to-machu-picchu', 'que-llevar-a-machu-picchu', 'o-que-levar-para-machu-picchu')),
    excerpt: p(
      t(
        'A short packing list for the citadel: documents, clothing and what to leave at the hotel.',
        'Una lista breve para la ciudadela: documentos, ropa y qué dejar en el hotel.',
        'Uma lista breve para a cidadela: documentos, roupas e o que deixar no hotel.',
      ),
    ),
    blocks: [
      {
        blockType: 'hero',
        image: 'machuPicchu',
        heading: p(t('What to bring to Machu Picchu', 'Qué llevar a Machu Picchu', 'O que levar para Machu Picchu')),
        buttons: [],
      },
      {
        blockType: 'rich-text',
        body: [
          p(
            t(
              'The weather changes quickly at 2,430 m. Pack light and in layers.',
              'El clima cambia rápido a 2430 m. Lleve poco equipaje y vístase por capas.',
              'O clima muda rápido a 2.430 m. Leve pouca bagagem e vista-se em camadas.',
            ),
          ),
          { heading: p(t('Essentials', 'Imprescindibles', 'Essenciais')) },
          {
            list: [
              t(
                'Original passport (it is checked at the entrance)',
                'Pasaporte original (lo piden en el ingreso)',
                'Passaporte original (é verificado na entrada)',
              ),
              t('Printed or digital ticket', 'Entrada impresa o digital', 'Ingresso impresso ou digital'),
              t('Rain jacket and sun hat', 'Casaca impermeable y sombrero', 'Jaqueta impermeável e chapéu'),
              t('Refillable water bottle', 'Botella de agua reutilizable', 'Garrafa de água reutilizável'),
              t('Insect repellent and sunscreen', 'Repelente y bloqueador solar', 'Repelente e protetor solar'),
            ].map(p),
          },
        ],
      },
      { blockType: 'image', image: 'citadel', caption: 'Machu Picchu' },
      {
        blockType: 'rich-text',
        body: [
          { heading: p(t('What is not allowed', 'Qué no está permitido', 'O que não é permitido')) },
          p(
            t(
              'Large backpacks, tripods, drones, umbrellas and single-use plastic bottles stay outside.',
              'Mochilas grandes, trípodes, drones, paraguas y botellas de plástico de un solo uso se quedan fuera.',
              'Mochilas grandes, tripés, drones, guarda-chuvas e garrafas plásticas descartáveis ficam de fora.',
            ),
          ),
          p(pillarNotes['machu-picchu']),
        ],
      },
      {
        blockType: 'cta',
        image: 'salkantayWide',
        heading: p(
          t(
            'Plan your visit with a local guide',
            'Planifique su visita con un guía local',
            'Planeje sua visita com um guia local',
          ),
        ),
        button: { label: talk, url: whatsapp },
      },
      comments,
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'carousel',
        heading: p(t('Keep reading', 'Siga leyendo', 'Continue lendo')),
        pages: ['vistadome'],
      },
      toursBlock(p),
    ],
  }
  return page
}
