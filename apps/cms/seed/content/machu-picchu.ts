import { days, moderate, type ClusterContent } from './clusters.ts'
import { t } from './types.ts'

/** Grupo de temas de Machu Picchu. */
export const machuPicchu: ClusterContent = {
  place: 'machu-picchu',
  guide: {
    image: 'citadel',
    title: t('Machu Picchu travel guide', 'Guía de viaje a Machu Picchu', 'Guia de viagem a Machu Picchu'),
    excerpt: t(
      'Everything to plan your visit: when to go, how to get there, tickets, altitude and what to bring.',
      'Todo para planificar su visita: cuándo ir, cómo llegar, entradas, altitud y qué llevar.',
      'Tudo para planejar sua visita: quando ir, como chegar, ingressos, altitude e o que levar.',
    ),
    heading: t(
      'Machu Picchu travel guide: how to plan your visit',
      'Guía de viaje a Machu Picchu: cómo planificar su visita',
      'Guia de viagem a Machu Picchu: como planejar sua visita',
    ),
    intro: t(
      'Visiting Machu Picchu takes three decisions: when to go, how to get there and how much time to give it. This guide sums up each one and takes you to the detail.',
      'Visitar Machu Picchu pide tres decisiones: cuándo ir, cómo llegar y cuánto tiempo dedicarle. Esta guía resume cada una y lo lleva al detalle.',
      'Visitar Machu Picchu exige três decisões: quando ir, como chegar e quanto tempo dedicar. Este guia resume cada uma e leva você aos detalhes.',
    ),
    sections: [
      {
        heading: t('When to go', 'Cuándo ir', 'Quando ir'),
        body: [
          t(
            'From May to September the weather is drier and the skies clearer, but it is also when most people come. April and October are a good middle ground. See [the best time to visit Machu Picchu](best-time), season by season.',
            'De mayo a setiembre el clima es más seco y el cielo más despejado, pero también llega más gente. Abril y octubre son un buen punto medio. Vea [la mejor época para visitar Machu Picchu](best-time), temporada por temporada.',
            'De maio a setembro o clima é mais seco e o céu mais limpo, mas também é quando chega mais gente. Abril e outubro são um bom meio-termo. Veja [a melhor época para visitar Machu Picchu](best-time), estação por estação.',
          ),
        ],
      },
      {
        heading: t('How to get there', 'Cómo llegar', 'Como chegar'),
        body: [
          t(
            'Almost everyone passes through Aguas Calientes, the town at the foot of the citadel. You can arrive by train, on foot or via Hidroeléctrica: we compare the three in [how to travel from Cusco to Machu Picchu](getting-there).',
            'Casi todos pasan por Aguas Calientes, el pueblo al pie de la ciudadela. Se llega en tren, a pie o por Hidroeléctrica: comparamos las tres opciones en [cómo viajar de Cusco a Machu Picchu](getting-there).',
            'Quase todos passam por Aguas Calientes, o povoado aos pés da cidadela. Chega-se de trem, a pé ou por Hidroeléctrica: comparamos as três opções em [como viajar de Cusco a Machu Picchu](getting-there).',
          ),
          t(
            'If you choose the train, the next question is which one: [Vistadome or Expedition](vistadome).',
            'Si elige el tren, la siguiente pregunta es cuál: [Vistadome o Expedition](vistadome).',
            'Se escolher o trem, a próxima pergunta é qual: [Vistadome ou Expedition](vistadome).',
          ),
        ],
      },
      {
        heading: t('Tickets and entry times', 'Entradas y horarios', 'Ingressos e horários'),
        body: [
          t(
            'Tickets are sold for a set date, time and circuit, so book them well ahead, above all for June and July. The visit lasts about 2.5 hours and is done with a guide.',
            'Las entradas se venden para una fecha, hora y circuito fijos: resérvelas con anticipación, sobre todo para junio y julio. La visita dura unas 2.5 horas y se hace con un guía.',
            'Os ingressos são vendidos para data, horário e circuito fixos: reserve com antecedência, sobretudo para junho e julho. A visita dura cerca de 2,5 horas e é feita com um guia.',
          ),
        ],
      },
      {
        heading: t('How long to stay', 'Cuánto tiempo quedarse', 'Quanto tempo ficar'),
        body: [
          t(
            'One or two days. Sleeping in Aguas Calientes lets you go up early and without rushing. Many travelers combine it with [Cusco](cusco) and the [Sacred Valley](sacred-valley).',
            'Uno o dos días. Dormir en Aguas Calientes permite subir temprano y sin prisa. Muchos viajeros lo combinan con [Cusco](cusco) y el [Valle Sagrado](sacred-valley).',
            'Um ou dois dias. Dormir em Aguas Calientes permite subir cedo e sem pressa. Muitos viajantes combinam com [Cusco](cusco) e o [Vale Sagrado](sacred-valley).',
          ),
        ],
      },
      {
        heading: t('Altitude', 'Altitud', 'Altitude'),
        body: [
          t(
            'Machu Picchu is at 2,430 m, lower than Cusco. Even so, most trips start in the city, so plan your first days to [acclimatize in Cusco](altitude).',
            'Machu Picchu está a 2430 m, más bajo que Cusco. Aun así, la mayoría de viajes empieza en la ciudad: planifique los primeros días para [aclimatarse en Cusco](altitude).',
            'Machu Picchu fica a 2.430 m, mais baixo que Cusco. Mesmo assim, a maioria das viagens começa na cidade: planeje os primeiros dias para [se aclimatar em Cusco](altitude).',
          ),
        ],
      },
      {
        heading: t('What to bring', 'Qué llevar', 'O que levar'),
        body: [
          t(
            'Your original passport, a rain jacket and little luggage: large backpacks are not allowed in. Here is [the full list of what to bring to Machu Picchu](what-to-bring).',
            'Su pasaporte original, una casaca impermeable y poco equipaje: no se permite el ingreso con mochilas grandes. Aquí está [la lista completa de qué llevar a Machu Picchu](what-to-bring).',
            'Seu passaporte original, uma jaqueta impermeável e pouca bagagem: não é permitido entrar com mochilas grandes. Aqui está [a lista completa do que levar para Machu Picchu](what-to-bring).',
          ),
        ],
      },
      {
        heading: t('Choosing your trip', 'Elegir su viaje', 'Escolher sua viagem'),
        body: [
          t(
            'You can go in two days on foot or make it part of a longer journey. Compare the [Machu Picchu tour options](machu-picchu-tours), or read more about [the destination](machu-picchu) first.',
            'Puede ir en dos días a pie o hacerlo parte de un viaje más largo. Compare las [opciones de tours a Machu Picchu](machu-picchu-tours) o conozca antes [el destino](machu-picchu).',
            'Você pode ir em dois dias a pé ou incluí-lo em uma viagem mais longa. Compare as [opções de passeios a Machu Picchu](machu-picchu-tours) ou conheça antes [o destino](machu-picchu).',
          ),
        ],
      },
    ],
    questions: [
      [
        t(
          'Can I visit Machu Picchu on my own?',
          '¿Puedo visitar Machu Picchu por mi cuenta?',
          'Posso visitar Machu Picchu por conta própria?',
        ),
        t(
          'You can travel on your own, but the visit inside is done with a guide and with a ticket for a set time.',
          'Puede viajar por su cuenta, pero el recorrido dentro se hace con un guía y con entrada para una hora fija.',
          'Você pode viajar por conta própria, mas o percurso interno é feito com um guia e com ingresso para um horário fixo.',
        ),
      ],
      [
        t(
          'Do I have to walk the Inca Trail to get there?',
          '¿Hay que hacer el Camino Inca para llegar?',
          'É preciso fazer a Trilha Inca para chegar?',
        ),
        t(
          'No. Most people arrive by train and take the bus up from Aguas Calientes.',
          'No. La mayoría llega en tren y sube en bus desde Aguas Calientes.',
          'Não. A maioria chega de trem e sobe de ônibus desde Aguas Calientes.',
        ),
      ],
    ],
    closing: t('Ready to see Machu Picchu?', '¿Listo para conocer Machu Picchu?', 'Pronto para conhecer Machu Picchu?'),
    closingImage: 'citadelMist',
    articles: ['best-time', 'getting-there', 'vistadome', 'what-to-bring'],
  },
  tours: {
    image: 'citadelMist',
    title: t('Machu Picchu tours', 'Tours a Machu Picchu', 'Passeios a Machu Picchu'),
    excerpt: t(
      'Compare our trips to Machu Picchu, from a 2-day walk to a 12-day journey through Peru.',
      'Compare nuestros viajes a Machu Picchu, desde una caminata de 2 días hasta un recorrido de 12 por el Perú.',
      'Compare nossas viagens a Machu Picchu, de uma trilha de 2 dias a um percurso de 12 pelo Peru.',
    ),
    heading: t(
      'Machu Picchu tours: choose how you want to arrive',
      'Tours a Machu Picchu: elija cómo quiere llegar',
      'Passeios a Machu Picchu: escolha como quer chegar',
    ),
    text: t(
      'On foot along an Inca trail or as part of a longer trip, with local guides.',
      'A pie por un camino inca o como parte de un viaje más largo, con guías locales.',
      'A pé por um caminho inca ou como parte de uma viagem mais longa, com guias locais.',
    ),
    question: t('Which tour should you choose?', '¿Qué tour elegir?', 'Qual passeio escolher?'),
    answer: [
      t(
        'If you want to arrive walking, the [2-day Inca Trail](inca-trail-2) is the shortest and the [Salkantay trek](salkantay-4) the most demanding. If you prefer to see more of the region, [Cusco in 7 days](cusco-7) adds the Sacred Valley.',
        'Si quiere llegar caminando, el [Camino Inca de 2 días](inca-trail-2) es el más corto y la [caminata de Salkantay](salkantay-4), la más exigente. Si prefiere conocer más de la región, [Cusco en 7 días](cusco-7) suma el Valle Sagrado.',
        'Se quer chegar caminhando, a [Trilha Inca de 2 dias](inca-trail-2) é a mais curta e a [trilha de Salkantay](salkantay-4), a mais exigente. Se prefere conhecer mais da região, [Cusco em 7 dias](cusco-7) acrescenta o Vale Sagrado.',
      ),
      t(
        'Still planning dates, tickets or trains? Start with the [Machu Picchu travel guide](machu-picchu-guide). If you can travel on a set date, see our [Peru tour deals](campaigns).',
        '¿Aún está viendo fechas, entradas o trenes? Empiece por la [guía de viaje a Machu Picchu](machu-picchu-guide). Si puede viajar en una fecha fija, vea nuestras [ofertas de tours en el Perú](campaigns).',
        'Ainda está vendo datas, ingressos ou trens? Comece pelo [guia de viagem a Machu Picchu](machu-picchu-guide). Se pode viajar em uma data fixa, veja nossas [ofertas de passeios no Peru](campaigns).',
      ),
    ],
    trips: t('Trips to Machu Picchu', 'Viajes a Machu Picchu', 'Viagens a Machu Picchu'),
    options: [
      [
        t('2 Day Inca Trail', 'Camino Inca de 2 días', 'Trilha Inca de 2 dias'),
        days(2),
        t('Arriving on foot with little time', 'Llegar a pie con poco tiempo', 'Chegar a pé com pouco tempo'),
        moderate,
      ],
      [
        t('Salkantay Trek', 'Caminata de Salkantay', 'Trilha de Salkantay'),
        days(4),
        t(
          'Snow peaks and several days of walking',
          'Nevados y varios días de caminata',
          'Nevados e vários dias de trilha',
        ),
        t('Challenging', 'Exigente', 'Exigente'),
      ],
      [
        t('Magical Cusco', 'Cusco Mágico', 'Cusco Mágico'),
        days(6),
        t('Cusco, the valley and the citadel', 'Cusco, el valle y la ciudadela', 'Cusco, o vale e a cidadela'),
        moderate,
      ],
      [
        t('Cusco 7 Day Tour', 'Cusco en 7 días', 'Cusco em 7 dias'),
        days(7),
        t('Going at an easier pace', 'Ir con más calma', 'Ir com mais calma'),
        moderate,
      ],
      [
        t('Treasures of Peru', 'Tesoros del Perú', 'Tesouros do Peru'),
        days(12),
        t('Seeing the coast as well', 'Conocer también la costa', 'Conhecer também a costa'),
        moderate,
      ],
    ],
    placesHeading: t('Places on the way', 'Lugares en el camino', 'Lugares no caminho'),
    places: ['machu-picchu', 'cusco', 'sacred-valley', 'inca-trail'],
    questions: [
      [
        t(
          'How far ahead should I book?',
          '¿Con cuánta anticipación debo reservar?',
          'Com quanta antecedência devo reservar?',
        ),
        t(
          'Several months for June and July, and also for the Inca Trail, which has limited permits and closes every February.',
          'Varios meses para junio y julio, y también para el Camino Inca, que tiene permisos limitados y cierra cada febrero.',
          'Vários meses para junho e julho, e também para a Trilha Inca, que tem permissões limitadas e fecha todo mês de fevereiro.',
        ),
      ],
      [
        t(
          'What if I do not want to walk much?',
          '¿Y si no quiero caminar mucho?',
          'E se eu não quiser caminhar muito?',
        ),
        t(
          'Choose one of the trips based in Cusco instead of a trek, and tell us so we can adjust the days with more walking.',
          'Elija uno de los viajes con base en Cusco en lugar de una caminata, y avísenos para ajustar los días con más recorrido a pie.',
          'Escolha uma das viagens com base em Cusco em vez de uma trilha, e avise-nos para ajustar os dias com mais percurso a pé.',
        ),
      ],
    ],
  },
}
