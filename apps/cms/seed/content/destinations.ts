import { experiencesBlock, guidesBlock } from './experiences.ts'
import type { Shared } from './shared.ts'
import { t, type Localize, type SeedPage } from './types.ts'

/**
 * Un destino de ejemplo y uno de sus atractivos. Muestran el pilar de destinos:
 * la página pilar no lista nada a mano; sus tarjetas se rellenan solas con los tours, los
 * atractivos y las guías que se relacionan con el destino.
 */
const author = (p: Localize) => ({
  author: 'Jhosep',
  role: p(t('Sales specialist in Cusco', 'Especialista en ventas en Cusco', 'Especialista em vendas em Cusco')),
  reviewedAt: '2026-11-10',
})

/** Página pilar de Cusco: ocupa la dirección de su categoría (/destinos/cusco/). */
export function cuscoHub(p: Localize, common: Shared): SeedPage {
  return {
    key: 'cusco',
    template: 'destination',
    category: 'cusco',
    categoryIndex: true,
    image: 'cusco',
    title: 'Cusco',
    excerpt: p(
      t(
        'What to see in Cusco, how many days you need, when to go and which tours leave from the city.',
        'Qué ver en Cusco, cuántos días hacen falta, cuándo ir y qué tours salen de la ciudad.',
        'O que ver em Cusco, quantos dias são necessários, quando ir e quais passeios saem da cidade.',
      ),
    ),
    byline: author(p),
    blocks: [
      {
        blockType: 'hero',
        image: 'cusco',
        heading: p(
          t(
            'Cusco: the capital of the Inca Empire',
            'Cusco: la capital del Imperio inca',
            'Cusco: a capital do Império Inca',
          ),
        ),
        text: p(
          t(
            'The starting point for Machu Picchu, the Sacred Valley and the high Andes.',
            'El punto de partida hacia Machu Picchu, el Valle Sagrado y los Andes altos.',
            'O ponto de partida para Machu Picchu, o Vale Sagrado e os Andes altos.',
          ),
        ),
        buttons: [{ label: common.talk, url: common.whatsapp }],
      },
      {
        blockType: 'rich-text',
        kicker: p(t('In short', 'En breve', 'Em resumo')),
        heading: p(
          t(
            'How many days do you need in Cusco?',
            '¿Cuántos días hacen falta en Cusco?',
            'Quantos dias são necessários em Cusco?',
          ),
        ),
        // Respuesta directa primero; el detalle, después.
        body: [
          p(
            t(
              'Plan at least four days in Cusco: one to acclimatize to 3,400 m, one for the city and its four nearby Inca sites, one for the Sacred Valley and one for Machu Picchu. With six or seven days you can add Rainbow Mountain or the Maras salt mines without rushing.',
              'Reserve al menos cuatro días en Cusco: uno para aclimatarse a los 3400 m, uno para la ciudad y sus cuatro sitios incas cercanos, uno para el Valle Sagrado y uno para Machu Picchu. Con seis o siete días puede sumar la Montaña de Colores o las salineras de Maras sin prisas.',
              'Reserve pelo menos quatro dias em Cusco: um para se aclimatar aos 3.400 m, um para a cidade e seus quatro sítios incas próximos, um para o Vale Sagrado e um para Machu Picchu. Com seis ou sete dias é possível incluir a Montanha Colorida ou as salinas de Maras sem pressa.',
            ),
          ),
          p(
            t(
              'To plan your days, see the [Cusco travel guide](cusco-guide). To see how to go with us, compare the [tours from Cusco](cusco-tours).',
              'Para organizar sus días, vea la [guía de viaje a Cusco](cusco-guide). Para ir con nosotros, compare los [tours desde Cusco](cusco-tours).',
              'Para organizar seus dias, veja o [guia de viagem a Cusco](cusco-guide). Para ir conosco, compare os [passeios desde Cusco](cusco-tours).',
            ),
          ),
        ],
      },
      {
        blockType: 'data-list',
        heading: p(t('Cusco at a glance', 'Cusco de un vistazo', 'Cusco em resumo')),
        items: [
          { label: p(t('Altitude', 'Altitud', 'Altitude')), value: '3,400 m' },
          {
            label: p(t('Best season', 'Mejor época', 'Melhor época')),
            value: p(
              t(
                'April to October (dry season)',
                'De abril a octubre (temporada seca)',
                'De abril a outubro (estação seca)',
              ),
            ),
          },
          {
            label: p(t('Getting there', 'Cómo llegar', 'Como chegar')),
            value: p(
              t('1 h 20 min flight from Lima', 'Vuelo de 1 h 20 min desde Lima', 'Voo de 1 h 20 min a partir de Lima'),
            ),
          },
          {
            label: p(t('Recommended stay', 'Estancia recomendada', 'Estadia recomendada')),
            value: p(t('4 to 7 days', 'De 4 a 7 días', 'De 4 a 7 dias')),
          },
        ],
      },
      {
        blockType: 'page-cards',
        source: 'auto',
        autoFrom: 'related',
        autoTemplate: 'tour',
        style: 'tours',
        layout: 'grid',
        kicker: p(t('Tours', 'Tours', 'Passeios')),
        heading: p(t('That visit Cusco', 'Que visitan Cusco', 'Que visitam Cusco')),
      },
      {
        blockType: 'page-cards',
        source: 'auto',
        autoFrom: 'related',
        autoTemplate: 'attraction',
        autoLimit: 48,
        style: 'posts',
        layout: 'grid',
        kicker: p(t('What to see', 'Qué ver', 'O que ver')),
        heading: p(t('In Cusco', 'En Cusco', 'Em Cusco')),
      },
      guidesBlock(p),
      experiencesBlock(p, 'cusco'),
      {
        blockType: 'faq',
        heading: p(t('Questions about Cusco', 'Preguntas sobre Cusco', 'Perguntas sobre Cusco')),
        items: [
          {
            question: p(
              t(
                'Is altitude sickness common in Cusco?',
                '¿Es frecuente el mal de altura en Cusco?',
                'O mal de altitude é comum em Cusco?',
              ),
            ),
            answer: p(
              t(
                'Mild symptoms are common on the first day at 3,400 m. Rest on arrival, drink water and avoid alcohol; most travelers feel fine within 24 to 48 hours.',
                'Los síntomas leves son habituales el primer día a 3400 m. Descanse al llegar, beba agua y evite el alcohol; la mayoría se siente bien en 24 a 48 horas.',
                'Sintomas leves são comuns no primeiro dia a 3.400 m. Descanse ao chegar, beba água e evite álcool; a maioria se sente bem em 24 a 48 horas.',
              ),
            ),
          },
          {
            question: p(
              t(
                'When is the best time to visit Cusco?',
                '¿Cuál es la mejor época para visitar Cusco?',
                'Qual é a melhor época para visitar Cusco?',
              ),
            ),
            answer: p(
              t(
                'From April to October, the dry season, with clear skies and cold nights. June to August is the busiest period.',
                'De abril a octubre, la temporada seca, con cielos despejados y noches frías. De junio a agosto es la época de más visitantes.',
                'De abril a outubro, a estação seca, com céu limpo e noites frias. De junho a agosto é o período mais movimentado.',
              ),
            ),
          },
        ],
      },
    ],
  }
}

/** Un atractivo de Cusco: vive bajo su destino (/destinos/cusco/sacsayhuaman/). */
export function sacsayhuaman(p: Localize, common: Shared): SeedPage {
  return {
    key: 'sacsayhuaman',
    template: 'attraction',
    category: 'cusco',
    image: 'sacsayhuaman',
    title: 'Sacsayhuamán',
    slug: 'sacsayhuaman',
    excerpt: p(
      t(
        'The Inca fortress above Cusco: what it is, how to get there, tickets and how long the visit takes.',
        'La fortaleza inca sobre Cusco: qué es, cómo llegar, entradas y cuánto dura la visita.',
        'A fortaleza inca acima de Cusco: o que é, como chegar, ingressos e quanto dura a visita.',
      ),
    ),
    byline: author(p),
    blocks: [
      {
        blockType: 'hero',
        image: 'sacsayhuaman',
        heading: p(
          t(
            'Sacsayhuamán: the Inca fortress above Cusco',
            'Sacsayhuamán: la fortaleza inca sobre Cusco',
            'Sacsayhuamán: a fortaleza inca acima de Cusco',
          ),
        ),
        buttons: [],
      },
      {
        blockType: 'rich-text',
        heading: p(t('What is Sacsayhuamán?', '¿Qué es Sacsayhuamán?', 'O que é Sacsayhuamán?')),
        body: [
          p(
            t(
              'Sacsayhuamán is an Inca ceremonial complex two kilometers north of Cusco, at 3,700 m. It is known for its three zigzag walls of limestone blocks, some over 100 tons, fitted without mortar. The visit takes about one hour and is included in the Cusco Tourist Ticket.',
              'Sacsayhuamán es un complejo ceremonial inca a dos kilómetros al norte de Cusco, a 3700 m. Es conocido por sus tres murallas en zigzag de bloques de caliza, algunos de más de 100 toneladas, encajados sin mortero. La visita dura alrededor de una hora y está incluida en el Boleto Turístico del Cusco.',
              'Sacsayhuamán é um complexo cerimonial inca a dois quilômetros ao norte de Cusco, a 3.700 m. É conhecido por suas três muralhas em zigue-zague de blocos de calcário, alguns com mais de 100 toneladas, encaixados sem argamassa. A visita dura cerca de uma hora e está incluída no Boleto Turístico de Cusco.',
            ),
          ),
        ],
      },
      {
        blockType: 'data-list',
        heading: p(t('Practical information', 'Datos prácticos', 'Informações práticas')),
        items: [
          { label: p(t('Altitude', 'Altitud', 'Altitude')), value: '3,700 m' },
          {
            label: p(t('Distance from Cusco', 'Distancia desde Cusco', 'Distância de Cusco')),
            value: p(
              t(
                '2 km (30 min on foot, 10 min by car)',
                '2 km (30 min a pie, 10 min en auto)',
                '2 km (30 min a pé, 10 min de carro)',
              ),
            ),
          },
          {
            label: p(t('Visit length', 'Duración de la visita', 'Duração da visita')),
            value: p(t('About 1 hour', 'Alrededor de 1 hora', 'Cerca de 1 hora')),
          },
          {
            label: p(t('Ticket', 'Entrada', 'Ingresso')),
            value: p(t('Cusco Tourist Ticket', 'Boleto Turístico del Cusco', 'Boleto Turístico de Cusco')),
          },
        ],
      },
      { blockType: 'gallery', images: ['sacsayhuaman', 'cusco', 'qoricancha'] },
      { blockType: 'map', latitude: -13.5098, longitude: -71.9817, zoom: 14, label: 'Sacsayhuamán' },
      {
        blockType: 'faq',
        heading: p(t('Frequently asked questions', 'Preguntas frecuentes', 'Perguntas frequentes')),
        items: [
          {
            question: p(
              t(
                'Can you walk to Sacsayhuamán from Cusco?',
                '¿Se puede ir a pie a Sacsayhuamán desde Cusco?',
                'Dá para ir a pé a Sacsayhuamán saindo de Cusco?',
              ),
            ),
            answer: p(
              t(
                'Yes. It is a steep 30-minute walk from the main square; take it slowly if you have just arrived at altitude.',
                'Sí. Es una subida empinada de 30 minutos desde la plaza de Armas; hágala con calma si acaba de llegar a la altura.',
                'Sim. É uma subida íngreme de 30 minutos a partir da praça principal; vá com calma se acabou de chegar à altitude.',
              ),
            ),
          },
        ],
      },
      common.contactBlock,
      {
        blockType: 'page-cards',
        source: 'auto',
        autoFrom: 'related',
        autoTemplate: 'tour',
        style: 'tours',
        layout: 'grid',
        heading: p(
          t('Tours that visit Sacsayhuamán', 'Tours que visitan Sacsayhuamán', 'Passeios que visitam Sacsayhuamán'),
        ),
      },
    ],
  }
}
