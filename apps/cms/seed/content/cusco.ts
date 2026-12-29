import { days, moderate, type ClusterContent } from './clusters.ts'
import { t } from './types.ts'

const demanding = t('Challenging', 'Exigente', 'Exigente')

/** Grupo de temas de Cusco. */
export const cusco: ClusterContent = {
  place: 'cusco',
  guide: {
    image: 'qoricancha',
    title: t('Cusco travel guide', 'Guía de viaje a Cusco', 'Guia de viagem a Cusco'),
    excerpt: t(
      'How to organize your days in Cusco: season, altitude, tickets, day trips and the way to Machu Picchu.',
      'Cómo organizar sus días en Cusco: temporada, altura, boletos, excursiones y la ruta a Machu Picchu.',
      'Como organizar seus dias em Cusco: estação, altitude, ingressos, excursões e o caminho até Machu Picchu.',
    ),
    heading: t(
      'Cusco travel guide: how to organize your days',
      'Guía de viaje a Cusco: cómo organizar sus días',
      'Guia de viagem a Cusco: como organizar seus dias',
    ),
    intro: t(
      'Almost every trip to the Peruvian Andes starts in Cusco. The order of your days matters: first adapt to the altitude, then go down to the valley and leave the highest places for the end.',
      'Casi todos los viajes a los Andes peruanos empiezan en Cusco. El orden de los días importa: primero adaptarse a la altura, luego bajar al valle y dejar lo más alto para el final.',
      'Quase todas as viagens aos Andes peruanos começam em Cusco. A ordem dos dias importa: primeiro se adaptar à altitude, depois descer ao vale e deixar o mais alto para o final.',
    ),
    sections: [
      {
        heading: t('Which months to choose', 'Qué meses elegir', 'Quais meses escolher'),
        body: [
          t(
            'From April to October it rains little and the sky is clear, although the nights are cold. June to August is the busiest period. If Machu Picchu is part of your trip, also check [its best months](best-time).',
            'De abril a octubre llueve poco y el cielo está despejado, aunque las noches son frías. De junio a agosto llega más gente. Si su viaje incluye Machu Picchu, revise también [sus mejores meses](best-time).',
            'De abril a outubro chove pouco e o céu fica limpo, embora as noites sejam frias. De junho a agosto chega mais gente. Se sua viagem inclui Machu Picchu, veja também [seus melhores meses](best-time).',
          ),
        ],
      },
      {
        heading: t('Your first day', 'Su primer día', 'Seu primeiro dia'),
        body: [
          t(
            'The flight from Lima takes 1 hour 20 minutes and leaves you at 3,400 m, so keep the first day light. Here is [how to acclimatize in Cusco](altitude) and when to ask for medical help.',
            'El vuelo desde Lima dura 1 hora 20 minutos y lo deja a 3400 m: tómese el primer día con calma. Aquí le explicamos [cómo aclimatarse en Cusco](altitude) y cuándo buscar atención médica.',
            'O voo desde Lima dura 1 hora e 20 minutos e deixa você a 3.400 m: leve o primeiro dia com calma. Aqui explicamos [como se aclimatar em Cusco](altitude) e quando procurar atendimento médico.',
          ),
        ],
      },
      {
        heading: t('The city and its ruins', 'La ciudad y sus ruinas', 'A cidade e suas ruínas'),
        body: [
          t(
            'Set aside a day for the historic center, the Qoricancha and the Inca sites above the city. The best known is [Sacsayhuamán](sacsayhuaman), 2 km away; entry is with the Cusco Tourist Ticket.',
            'Dedique un día al centro histórico, al Qoricancha y a los sitios incas que están sobre la ciudad. El más conocido es [Sacsayhuamán](sacsayhuaman), a 2 km; se ingresa con el Boleto Turístico del Cusco.',
            'Reserve um dia para o centro histórico, o Qoricancha e os sítios incas acima da cidade. O mais conhecido é [Sacsayhuamán](sacsayhuaman), a 2 km; a entrada é com o Boleto Turístico de Cusco.',
          ),
        ],
      },
      {
        heading: t('Day trips from Cusco', 'Excursiones desde Cusco', 'Excursões desde Cusco'),
        body: [
          t(
            'The [Sacred Valley](sacred-valley) is lower than the city and a good second stop. Leave [Rainbow Mountain](rainbow-mountain) and [Humantay Lake](humantay) for when you are already acclimatized: both are much higher.',
            'El [Valle Sagrado](sacred-valley) está más bajo que la ciudad y es una buena segunda parada. Deje la [Montaña de Colores](rainbow-mountain) y la [Laguna Humantay](humantay) para cuando ya esté aclimatado: ambas están mucho más alto.',
            'O [Vale Sagrado](sacred-valley) fica mais baixo que a cidade e é uma boa segunda parada. Deixe a [Montanha Colorida](rainbow-mountain) e a [Lagoa Humantay](humantay) para quando já estiver aclimatado: ambas ficam muito mais altas.',
          ),
        ],
      },
      {
        heading: t('From Cusco to Machu Picchu', 'De Cusco a Machu Picchu', 'De Cusco a Machu Picchu'),
        body: [
          t(
            'You can go by train, on foot or via Hidroeléctrica: see [how to travel from Cusco to Machu Picchu](getting-there). For tickets, times and what to bring, continue with the [Machu Picchu travel guide](machu-picchu-guide).',
            'Puede ir en tren, a pie o por Hidroeléctrica: vea [cómo viajar de Cusco a Machu Picchu](getting-there). Para entradas, horarios y qué llevar, siga con la [guía de viaje a Machu Picchu](machu-picchu-guide).',
            'Você pode ir de trem, a pé ou por Hidroeléctrica: veja [como viajar de Cusco a Machu Picchu](getting-there). Para ingressos, horários e o que levar, siga com o [guia de viagem a Machu Picchu](machu-picchu-guide).',
          ),
        ],
      },
      {
        heading: t('Putting your trip together', 'Armar su viaje', 'Montar sua viagem'),
        body: [
          t(
            'If you prefer everything arranged, compare the [tours from Cusco](cusco-tours) by the days you have. If you are still deciding, get to know [Cusco](cusco) first.',
            'Si prefiere llevar todo resuelto, compare los [tours desde Cusco](cusco-tours) según los días que tenga. Si aún está decidiendo, conozca primero [Cusco](cusco).',
            'Se prefere levar tudo resolvido, compare os [passeios desde Cusco](cusco-tours) conforme os dias que tiver. Se ainda está decidindo, conheça primeiro [Cusco](cusco).',
          ),
        ],
      },
    ],
    questions: [
      [
        t(
          'Should I visit Machu Picchu on my first day?',
          '¿Conviene ir a Machu Picchu el primer día?',
          'Convém ir a Machu Picchu no primeiro dia?',
        ),
        t(
          'It is better to wait. A first day of rest and a second in the Sacred Valley make the rest of the trip easier.',
          'Es mejor esperar. Un primer día de descanso y un segundo en el Valle Sagrado hacen más llevadero el resto del viaje.',
          'É melhor esperar. Um primeiro dia de descanso e um segundo no Vale Sagrado tornam o resto da viagem mais fácil.',
        ),
      ],
      [
        t(
          'Can I sleep in the Sacred Valley instead of Cusco?',
          '¿Puedo dormir en el Valle Sagrado en lugar de Cusco?',
          'Posso dormir no Vale Sagrado em vez de Cusco?',
        ),
        t(
          'Yes. It is lower than the city, and from Ollantaytambo you can take the train to Aguas Calientes.',
          'Sí. Está más bajo que la ciudad y desde Ollantaytambo puede tomar el tren a Aguas Calientes.',
          'Sim. Fica mais baixo que a cidade e de Ollantaytambo você pode pegar o trem para Aguas Calientes.',
        ),
      ],
    ],
    closing: t('Ready to see Cusco?', '¿Listo para conocer Cusco?', 'Pronto para conhecer Cusco?'),
    closingImage: 'sacsayhuaman',
    articles: ['altitude', 'getting-there', 'vistadome'],
  },
  tours: {
    image: 'sacsayhuaman',
    title: t('Cusco tours', 'Tours en Cusco', 'Passeios em Cusco'),
    excerpt: t(
      'Trips that start in Cusco, from 2 to 7 days: the city and the valley, or a trek in the high Andes.',
      'Viajes que empiezan en Cusco, de 2 a 7 días: la ciudad y el valle, o una caminata por los Andes altos.',
      'Viagens que começam em Cusco, de 2 a 7 dias: a cidade e o vale, ou uma trilha pelos altos Andes.',
    ),
    heading: t(
      'Cusco tours: how many days do you have?',
      'Tours en Cusco: ¿cuántos días tiene?',
      'Passeios em Cusco: quantos dias você tem?',
    ),
    text: t(
      'Trips that start in the city, from 2 to 7 days, with local guides.',
      'Viajes que empiezan en la ciudad, de 2 a 7 días, con guías locales.',
      'Viagens que começam na cidade, de 2 a 7 dias, com guias locais.',
    ),
    question: t('Culture or trekking?', '¿Cultura o caminata?', 'Cultura ou trilha?'),
    // Los tours se eligen a mano: casi todos pasan por Cusco y la lista repetiría el catálogo.
    answer: [
      t(
        'For the city, the valley and Machu Picchu, choose [Cusco in 6 days](cusco-6) or [in 7](cusco-7). To walk, [Choquequirao](choquequirao-4) and [Salkantay](salkantay-4) take 4 days, and [Ausangate](ausangate-6), 6.',
        'Para la ciudad, el valle y Machu Picchu, elija [Cusco en 6 días](cusco-6) o [en 7](cusco-7). Para caminar, [Choquequirao](choquequirao-4) y [Salkantay](salkantay-4) toman 4 días, y [Ausangate](ausangate-6), 6.',
        'Para a cidade, o vale e Machu Picchu, escolha [Cusco em 6 dias](cusco-6) ou [em 7](cusco-7). Para caminhar, [Choquequirao](choquequirao-4) e [Salkantay](salkantay-4) levam 4 dias, e [Ausangate](ausangate-6), 6.',
      ),
      t(
        'Before a trek, add a couple of days to acclimatize: the [Cusco travel guide](cusco-guide) explains how to organize them. If the citadel is your priority, go straight to the [Machu Picchu tours](machu-picchu-tours). For trips with a set date, see our [Peru tour deals](campaigns).',
        'Antes de una caminata, sume un par de días para aclimatarse: la [guía de viaje a Cusco](cusco-guide) explica cómo organizarlos. Si su prioridad es la ciudadela, vaya directo a los [tours a Machu Picchu](machu-picchu-tours). Para viajes con fecha fija, vea nuestras [ofertas de tours en el Perú](campaigns).',
        'Antes de uma trilha, some uns dois dias para se aclimatar: o [guia de viagem a Cusco](cusco-guide) explica como organizá-los. Se sua prioridade é a cidadela, vá direto aos [passeios a Machu Picchu](machu-picchu-tours). Para viagens com data fixa, veja nossas [ofertas de passeios no Peru](campaigns).',
      ),
    ],
    trips: t('Trips that start in Cusco', 'Viajes que empiezan en Cusco', 'Viagens que começam em Cusco'),
    pages: ['cusco-7', 'cusco-6', 'choquequirao-4', 'ausangate-6', 'salkantay-4', 'inca-trail-2'],
    options: [
      [
        t('2 Day Inca Trail', 'Camino Inca de 2 días', 'Trilha Inca de 2 dias'),
        days(2),
        t('A short walk to Machu Picchu', 'Una caminata corta a Machu Picchu', 'Uma trilha curta até Machu Picchu'),
        moderate,
      ],
      [
        t('Choquequirao Trek', 'Caminata a Choquequirao', 'Trilha a Choquequirao'),
        days(4),
        t(
          'An Inca city with few visitors',
          'Una ciudad inca con pocos visitantes',
          'Uma cidade inca com poucos visitantes',
        ),
        moderate,
      ],
      [
        t('Salkantay Trek', 'Caminata de Salkantay', 'Trilha de Salkantay'),
        days(4),
        t('Snow peaks and Machu Picchu', 'Nevados y Machu Picchu', 'Nevados e Machu Picchu'),
        demanding,
      ],
      [
        t('Magical Cusco', 'Cusco Mágico', 'Cusco Mágico'),
        days(6),
        t('The essentials without rushing', 'Lo esencial sin correr', 'O essencial sem pressa'),
        moderate,
      ],
      [
        t('Ausangate & Rainbow Mountain', 'Ausangate y Montaña de Colores', 'Ausangate e Montanha Colorida'),
        days(6),
        t('High mountains and camping', 'Alta montaña y campamento', 'Alta montanha e acampamento'),
        moderate,
      ],
      [
        t('Cusco 7 Day Tour', 'Cusco en 7 días', 'Cusco em 7 dias'),
        days(7),
        t('City, valley and living culture', 'Ciudad, valle y cultura viva', 'Cidade, vale e cultura viva'),
        moderate,
      ],
    ],
    placesHeading: t('What you can add', 'Qué puede sumar', 'O que você pode somar'),
    places: ['cusco', 'sacred-valley', 'rainbow-mountain', 'humantay'],
    questions: [
      [
        t(
          'Do the tours start on any date?',
          '¿Los tours salen en cualquier fecha?',
          'Os passeios saem em qualquer data?',
        ),
        t(
          'Tell us your dates and we will confirm availability. The Inca Trail closes every February.',
          'Indíquenos sus fechas y le confirmamos la disponibilidad. El Camino Inca cierra cada febrero.',
          'Informe suas datas e confirmamos a disponibilidade. A Trilha Inca fecha todo mês de fevereiro.',
        ),
      ],
      [
        t(
          'Can I join a cultural trip with a trek?',
          '¿Puedo unir un viaje cultural con una caminata?',
          'Posso unir uma viagem cultural com uma trilha?',
        ),
        t(
          'Yes. Tell us how many days you have and we will put together a proposal.',
          'Sí. Cuéntenos cuántos días tiene y le armamos una propuesta.',
          'Sim. Conte quantos dias você tem e montamos uma proposta.',
        ),
      ],
    ],
  },
}
