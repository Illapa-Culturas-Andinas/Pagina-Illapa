import { experiencesBlock, guidesBlock } from './experiences.ts'
import type { ImageKey } from './images.ts'
import { sectionUrl } from './sections.ts'
import type { Shared } from './shared.ts'
import { t, type Localize, type SeedContent, type SeedPage, type T } from './types.ts'

/**
 * Los demás destinos de la portada. Todos comparten la misma página pilar, más breve que la de
 * Cusco: respuesta directa, datos prácticos y los tours que los visitan, que se rellenan solos.
 */
type Place = {
  key: string
  image: ImageKey
  title: T
  slug: T
  excerpt: T
  heading: T
  question: T
  answer: T
  /** Hacia su guía pilar y su selección de tours, si las tiene. */
  next?: T
  altitude: T
  season: T
  access: T
  stay: T
}

const dry = t(
  'April to October (dry season)',
  'De abril a octubre (temporada seca)',
  'De abril a outubro (estação seca)',
)
const same = (value: string) => t(value, value, value)

const places: Place[] = [
  {
    key: 'machu-picchu',
    image: 'machuPicchu',
    title: same('Machu Picchu'),
    slug: same('machu-picchu'),
    excerpt: t(
      'The Inca citadel among the clouds: how to get there, tickets and how long to stay.',
      'La ciudadela inca entre las nubes: cómo llegar, entradas y cuánto tiempo quedarse.',
      'A cidadela inca entre as nuvens: como chegar, ingressos e quanto tempo ficar.',
    ),
    heading: t(
      'Machu Picchu: the Inca citadel among the clouds',
      'Machu Picchu: la ciudadela inca entre las nubes',
      'Machu Picchu: a cidadela inca entre as nuvens',
    ),
    question: t('How do you get to Machu Picchu?', '¿Cómo se llega a Machu Picchu?', 'Como se chega a Machu Picchu?'),
    answer: t(
      'Most travelers take the train from Ollantaytambo to Aguas Calientes and then a 30-minute bus up to the entrance. You can also arrive on foot by the Inca Trail or the Salkantay route. Tickets are sold for a set date, time and circuit, so book them well ahead.',
      'La mayoría toma el tren de Ollantaytambo a Aguas Calientes y luego un bus de 30 minutos hasta el ingreso. También se llega a pie por el Camino Inca o la ruta de Salkantay. Las entradas se venden para una fecha, hora y circuito fijos: conviene reservarlas con anticipación.',
      'A maioria pega o trem de Ollantaytambo a Aguas Calientes e depois um ônibus de 30 minutos até a entrada. Também se chega a pé pela Trilha Inca ou pela rota de Salkantay. Os ingressos são vendidos para data, horário e circuito fixos: convém reservar com antecedência.',
    ),
    next: t(
      'To plan your visit step by step, see the [Machu Picchu travel guide](machu-picchu-guide). To see how to go with us, compare the [Machu Picchu tours](machu-picchu-tours).',
      'Para planificar su visita paso a paso, vea la [guía de viaje a Machu Picchu](machu-picchu-guide). Para ir con nosotros, compare los [tours a Machu Picchu](machu-picchu-tours).',
      'Para planejar sua visita passo a passo, veja o [guia de viagem a Machu Picchu](machu-picchu-guide). Para ir conosco, compare os [passeios a Machu Picchu](machu-picchu-tours).',
    ),
    altitude: same('2,430 m'),
    season: dry,
    access: t(
      'Train from Ollantaytambo and bus from Aguas Calientes',
      'Tren desde Ollantaytambo y bus desde Aguas Calientes',
      'Trem de Ollantaytambo e ônibus de Aguas Calientes',
    ),
    stay: t('1 to 2 days', 'De 1 a 2 días', 'De 1 a 2 dias'),
  },
  {
    key: 'sacred-valley',
    image: 'ollantaytambo',
    title: t('Sacred Valley', 'Valle Sagrado', 'Vale Sagrado'),
    slug: t('sacred-valley', 'valle-sagrado', 'vale-sagrado'),
    excerpt: t(
      'Pisac, Ollantaytambo, Maras and Moray: Inca towns and terraces along the Urubamba.',
      'Pisac, Ollantaytambo, Maras y Moray: pueblos y andenes incas junto al Urubamba.',
      'Pisac, Ollantaytambo, Maras e Moray: povoados e terraços incas junto ao Urubamba.',
    ),
    heading: t(
      'Sacred Valley: Inca towns along the Urubamba',
      'Valle Sagrado: pueblos incas junto al Urubamba',
      'Vale Sagrado: povoados incas junto ao Urubamba',
    ),
    question: t(
      'How many days do you need in the Sacred Valley?',
      '¿Cuántos días hacen falta en el Valle Sagrado?',
      'Quantos dias são necessários no Vale Sagrado?',
    ),
    answer: t(
      'One day is enough for Pisac and Ollantaytambo; with two you can add the Maras salt mines and the circular terraces of Moray. It is lower than Cusco, so it is a good place to sleep on your first nights and to take the train to Machu Picchu.',
      'Un día alcanza para Pisac y Ollantaytambo; con dos puede sumar las salineras de Maras y los andenes circulares de Moray. Está más bajo que Cusco: es un buen lugar para dormir las primeras noches y para tomar el tren a Machu Picchu.',
      'Um dia basta para Pisac e Ollantaytambo; com dois dá para incluir as salinas de Maras e os terraços circulares de Moray. Fica mais baixo que Cusco: é um bom lugar para dormir nas primeiras noites e para pegar o trem a Machu Picchu.',
    ),
    altitude: t('About 2,900 m', 'Unos 2900 m', 'Cerca de 2.900 m'),
    season: dry,
    access: t(
      '1 to 2 hours by road from Cusco',
      'De 1 a 2 horas por carretera desde Cusco',
      'De 1 a 2 horas de estrada desde Cusco',
    ),
    stay: t('1 to 2 days', 'De 1 a 2 días', 'De 1 a 2 dias'),
  },
  {
    key: 'salkantay',
    image: 'salkantay',
    title: same('Salkantay'),
    slug: same('salkantay'),
    excerpt: t(
      'The great alternative trek to Machu Picchu, from the snow peaks to the cloud forest.',
      'La gran ruta alternativa a Machu Picchu, de los nevados a la selva de montaña.',
      'A grande rota alternativa a Machu Picchu, dos picos nevados à floresta de montanha.',
    ),
    heading: t(
      'Salkantay: on foot under the snow peak',
      'Salkantay: a pie bajo el nevado',
      'Salkantay: a pé sob o pico nevado',
    ),
    question: t('How hard is the Salkantay trek?', '¿Qué tan difícil es el Salkantay?', 'Quão difícil é a Salkantay?'),
    answer: t(
      'It is a demanding trek of four or five days. The hardest stretch is the climb to the Salkantay Pass, above 4,600 m; from there the trail goes down to the cloud forest. Spend at least two days in Cusco first to acclimatize.',
      'Es una caminata exigente de cuatro o cinco días. El tramo más duro es la subida al abra Salkantay, a más de 4600 m; desde allí el camino baja hacia la selva de montaña. Pase antes al menos dos días en Cusco para aclimatarse.',
      'É uma trilha exigente de quatro ou cinco dias. O trecho mais duro é a subida ao passo Salkantay, a mais de 4.600 m; dali o caminho desce para a floresta de montanha. Passe antes pelo menos dois dias em Cusco para se aclimatar.',
    ),
    altitude: t('Over 4,600 m at the pass', 'Más de 4600 m en el abra', 'Mais de 4.600 m no passo'),
    season: dry,
    access: t(
      'By road from Cusco to Soraypampa',
      'Por carretera de Cusco a Soraypampa',
      'Por estrada de Cusco a Soraypampa',
    ),
    stay: t('4 to 5 days', 'De 4 a 5 días', 'De 4 a 5 dias'),
  },
  {
    key: 'rainbow-mountain',
    image: 'rainbow',
    title: t('Rainbow Mountain', 'Montaña de 7 Colores', 'Montanha Colorida'),
    slug: t('rainbow-mountain', 'montana-de-7-colores', 'montanha-colorida'),
    excerpt: t(
      'Vinicunca and its striped slopes, a high-altitude day trip from Cusco.',
      'Vinicunca y sus laderas a franjas, una excursión de altura desde Cusco.',
      'Vinicunca e suas encostas listradas, um passeio de altitude desde Cusco.',
    ),
    heading: t(
      'Rainbow Mountain: the colors of Vinicunca',
      'Montaña de 7 Colores: las franjas de Vinicunca',
      'Montanha Colorida: as cores de Vinicunca',
    ),
    question: t(
      'Can you visit Rainbow Mountain in one day?',
      '¿Se puede visitar la Montaña de 7 Colores en un día?',
      'Dá para visitar a Montanha Colorida em um dia?',
    ),
    answer: t(
      'Yes. Vinicunca is a full-day trip from Cusco: about three hours by road and a walk to a viewpoint at around 5,000 m. The path is not technical, but the altitude is demanding: spend at least two days in Cusco first.',
      'Sí. Vinicunca se visita en un día completo desde Cusco: unas tres horas por carretera y una caminata hasta un mirador a unos 5000 m. El camino no es técnico, pero la altura exige: pase antes al menos dos días en Cusco.',
      'Sim. Vinicunca é um passeio de dia inteiro a partir de Cusco: cerca de três horas de estrada e uma caminhada até um mirante a uns 5.000 m. O caminho não é técnico, mas a altitude exige: passe antes pelo menos dois dias em Cusco.',
    ),
    next: t(
      'To go on a set date with everything arranged, see our [Peru tour deals](campaigns).',
      'Para ir en una fecha fija y con todo organizado, vea nuestras [ofertas de tours en el Perú](campaigns).',
      'Para ir em uma data fixa e com tudo organizado, veja nossas [ofertas de passeios no Peru](campaigns).',
    ),
    altitude: t('Around 5,000 m at the viewpoint', 'Unos 5000 m en el mirador', 'Cerca de 5.000 m no mirante'),
    season: dry,
    access: t(
      'About 3 hours by road from Cusco',
      'Unas 3 horas por carretera desde Cusco',
      'Cerca de 3 horas de estrada desde Cusco',
    ),
    stay: t('1 day', '1 día', '1 dia'),
  },
  {
    key: 'ausangate',
    image: 'ausangate',
    title: same('Ausangate'),
    slug: same('ausangate'),
    excerpt: t(
      'Glaciers and turquoise lagoons around the highest snow peak in Cusco.',
      'Glaciares y lagunas turquesas alrededor del nevado más alto de Cusco.',
      'Geleiras e lagoas turquesa ao redor do pico nevado mais alto de Cusco.',
    ),
    heading: t(
      'Ausangate: lagoons at the foot of the glacier',
      'Ausangate: lagunas al pie del glaciar',
      'Ausangate: lagoas aos pés da geleira',
    ),
    question: t('How do you visit Ausangate?', '¿Cómo se visita el Ausangate?', 'Como se visita o Ausangate?'),
    answer: t(
      'There are two ways: a day trip to the seven lagoons at the foot of the peak, or the full circuit, a trek of several days that crosses passes at around 5,000 m. Both start near Tinki, southeast of Cusco, and both call for good acclimatization.',
      'Hay dos formas: una excursión de un día a las siete lagunas al pie del nevado, o el circuito completo, una travesía de varios días que cruza pasos a unos 5000 m. Ambas empiezan cerca de Tinki, al sureste de Cusco, y piden buena aclimatación.',
      'Há duas formas: um passeio de um dia às sete lagoas aos pés do pico, ou o circuito completo, uma travessia de vários dias que cruza passos a cerca de 5.000 m. Ambas começam perto de Tinki, a sudeste de Cusco, e pedem boa aclimatação.',
    ),
    altitude: t(
      'Lagoons above 4,400 m; passes around 5,000 m',
      'Lagunas a más de 4400 m; pasos a unos 5000 m',
      'Lagoas a mais de 4.400 m; passos a cerca de 5.000 m',
    ),
    season: dry,
    access: t('By road from Cusco to Tinki', 'Por carretera de Cusco a Tinki', 'Por estrada de Cusco a Tinki'),
    stay: t(
      '1 day, or 4 to 6 for the circuit',
      '1 día, o de 4 a 6 para el circuito',
      '1 dia, ou de 4 a 6 para o circuito',
    ),
  },
  {
    key: 'humantay',
    image: 'humantay',
    title: t('Humantay Lake', 'Laguna Humantay', 'Lagoa Humantay'),
    slug: t('humantay-lake', 'laguna-humantay', 'lagoa-humantay'),
    excerpt: t(
      'A turquoise lagoon under a glacier, a day trip from Cusco.',
      'Una laguna turquesa bajo un glaciar, a un día de excursión desde Cusco.',
      'Uma lagoa turquesa sob uma geleira, em um passeio de um dia desde Cusco.',
    ),
    heading: t(
      'Humantay Lake: turquoise water under the glacier',
      'Laguna Humantay: agua turquesa bajo el glaciar',
      'Lagoa Humantay: água turquesa sob a geleira',
    ),
    question: t(
      'How long is the walk to Humantay Lake?',
      '¿Cuánto se camina hasta la laguna Humantay?',
      'Quanto se caminha até a lagoa Humantay?',
    ),
    answer: t(
      'From Soraypampa the climb takes between one hour and an hour and a half. It is short but steep, and the lagoon is at about 4,200 m, so go slowly and acclimatize in Cusco first. It can be visited in a day or on the first day of the Salkantay trek.',
      'Desde Soraypampa la subida toma entre una hora y hora y media. Es corta pero empinada, y la laguna está a unos 4200 m: vaya con calma y aclimátese antes en Cusco. Se visita en un día o en la primera jornada del Salkantay.',
      'De Soraypampa a subida leva entre uma hora e uma hora e meia. É curta, mas íngreme, e a lagoa fica a cerca de 4.200 m: vá com calma e aclimate-se antes em Cusco. Pode ser visitada em um dia ou na primeira jornada da Salkantay.',
    ),
    altitude: t('About 4,200 m', 'Unos 4200 m', 'Cerca de 4.200 m'),
    season: dry,
    access: t(
      'By road from Cusco to Soraypampa',
      'Por carretera de Cusco a Soraypampa',
      'Por estrada de Cusco a Soraypampa',
    ),
    stay: t('1 day', '1 día', '1 dia'),
  },
  {
    key: 'inca-trail',
    image: 'incaTrail',
    title: t('Inca Trail', 'Camino Inca', 'Trilha Inca'),
    slug: t('inca-trail', 'camino-inca', 'trilha-inca'),
    excerpt: t(
      'The original stone path to Machu Picchu: permits, days and what to expect.',
      'El camino de piedra original a Machu Picchu: permisos, días y qué esperar.',
      'O caminho de pedra original a Machu Picchu: licenças, dias e o que esperar.',
    ),
    heading: t(
      'Inca Trail: the original path to Machu Picchu',
      'Camino Inca: la ruta original a Machu Picchu',
      'Trilha Inca: a rota original a Machu Picchu',
    ),
    question: t(
      'Do you need a permit for the Inca Trail?',
      '¿Hace falta permiso para el Camino Inca?',
      'É preciso licença para a Trilha Inca?',
    ),
    answer: t(
      'Yes. Permits are limited each day, are issued in your name and are only sold through authorized agencies, so book months ahead for the dry season. The classic route takes four days and there is a short two-day version. The trail closes every February for maintenance.',
      'Sí. Los permisos son limitados por día, van a su nombre y solo se venden a través de agencias autorizadas: reserve con meses de anticipación para la temporada seca. La ruta clásica toma cuatro días y hay una versión corta de dos. El camino cierra cada febrero por mantenimiento.',
      'Sim. As licenças são limitadas por dia, saem em seu nome e só são vendidas por agências autorizadas: reserve com meses de antecedência para a estação seca. A rota clássica leva quatro dias e há uma versão curta de dois. A trilha fecha todo mês de fevereiro para manutenção.',
    ),
    altitude: t('4,215 m at the highest pass', '4215 m en el paso más alto', '4.215 m no passo mais alto'),
    season: t(
      'April to October; closed in February',
      'De abril a octubre; cierra en febrero',
      'De abril a outubro; fecha em fevereiro',
    ),
    access: t(
      'On foot, from the Ollantaytambo area',
      'A pie, desde la zona de Ollantaytambo',
      'A pé, a partir da região de Ollantaytambo',
    ),
    stay: t('2 or 4 days', '2 o 4 días', '2 ou 4 dias'),
  },
  {
    key: 'choquequirao',
    image: 'choquequirao',
    title: same('Choquequirao'),
    slug: same('choquequirao'),
    excerpt: t(
      'A great Inca city with few visitors, reached on foot across the Apurímac canyon.',
      'Una gran ciudad inca con pocos visitantes, a la que se llega a pie por el cañón del Apurímac.',
      'Uma grande cidade inca com poucos visitantes, alcançada a pé pelo cânion do Apurímac.',
    ),
    heading: t(
      'Choquequirao: the Inca city above the Apurímac',
      'Choquequirao: la ciudad inca sobre el Apurímac',
      'Choquequirao: a cidade inca acima do Apurímac',
    ),
    question: t('How do you get to Choquequirao?', '¿Cómo se llega a Choquequirao?', 'Como se chega a Choquequirao?'),
    answer: t(
      'Only on foot. The usual route goes down to the Apurímac river and climbs the other side of the canyon, and takes four or five days there and back. The slopes are long and hot, so it suits travelers used to walking.',
      'Solo a pie. La ruta habitual baja hasta el río Apurímac y sube por el otro lado del cañón, y toma cuatro o cinco días entre ida y vuelta. Las cuestas son largas y calurosas: es para quien está acostumbrado a caminar.',
      'Somente a pé. A rota habitual desce até o rio Apurímac e sobe pelo outro lado do cânion, e leva quatro ou cinco dias entre ida e volta. As ladeiras são longas e quentes: é para quem está acostumado a caminhar.',
    ),
    altitude: t('About 3,000 m', 'Unos 3000 m', 'Cerca de 3.000 m'),
    season: dry,
    access: t(
      'By road to Cachora and then on foot',
      'Por carretera a Cachora y luego a pie',
      'Por estrada a Cachora e depois a pé',
    ),
    stay: t('4 to 5 days', 'De 4 a 5 días', 'De 4 a 5 dias'),
  },
  {
    key: 'paracas',
    image: 'paracas',
    title: same('Paracas'),
    slug: same('paracas'),
    excerpt: t(
      'Sea lions, red beaches and cliffs where the desert meets the Pacific.',
      'Lobos marinos, playas rojas y acantilados donde el desierto llega al Pacífico.',
      'Leões-marinhos, praias vermelhas e falésias onde o deserto encontra o Pacífico.',
    ),
    heading: t(
      'Paracas: where the desert meets the sea',
      'Paracas: donde el desierto llega al mar',
      'Paracas: onde o deserto encontra o mar',
    ),
    question: t('What can you do in Paracas?', '¿Qué hacer en Paracas?', 'O que fazer em Paracas?'),
    answer: t(
      'Take the morning boat to the Ballestas Islands to see sea lions, penguins and seabirds, and spend the afternoon in the National Reserve, with its red beach and its cliffs over the Pacific. One full day is enough for both.',
      'Tome por la mañana la lancha a las islas Ballestas para ver lobos marinos, pingüinos y aves, y dedique la tarde a la Reserva Nacional, con su playa roja y sus acantilados sobre el Pacífico. Un día completo alcanza para ambas.',
      'Pegue pela manhã a lancha às ilhas Ballestas para ver leões-marinhos, pinguins e aves, e dedique a tarde à Reserva Nacional, com sua praia vermelha e suas falésias sobre o Pacífico. Um dia inteiro basta para as duas.',
    ),
    altitude: t('Sea level', 'Nivel del mar', 'Nível do mar'),
    season: t(
      'All year; warmer from December to March',
      'Todo el año; más calor de diciembre a marzo',
      'O ano todo; mais calor de dezembro a março',
    ),
    access: t(
      'About 4 hours by road from Lima',
      'Unas 4 horas por carretera desde Lima',
      'Cerca de 4 horas de estrada desde Lima',
    ),
    stay: t('1 to 2 days', 'De 1 a 2 días', 'De 1 a 2 dias'),
  },
  {
    key: 'huacachina',
    image: 'huacachina',
    title: same('Huacachina'),
    slug: same('huacachina'),
    excerpt: t(
      'A palm-lined oasis among giant dunes, next to Ica.',
      'Un oasis con palmeras entre dunas gigantes, junto a Ica.',
      'Um oásis com palmeiras entre dunas gigantes, ao lado de Ica.',
    ),
    heading: t(
      'Huacachina: an oasis among the dunes',
      'Huacachina: un oasis entre las dunas',
      'Huacachina: um oásis entre as dunas',
    ),
    question: t('What can you do in Huacachina?', '¿Qué hacer en Huacachina?', 'O que fazer em Huacachina?'),
    answer: t(
      'Huacachina is known for its buggy rides over the dunes and for sandboarding, best in the late afternoon, when the heat drops and the sun sets over the desert. You can also walk around the lagoon and visit the wineries near Ica.',
      'Huacachina es conocida por los paseos en tubulares sobre las dunas y por el sandboard, mejor al final de la tarde, cuando baja el calor y el sol se pone sobre el desierto. También puede rodear la laguna a pie y visitar las bodegas cercanas a Ica.',
      'Huacachina é conhecida pelos passeios de buggy sobre as dunas e pelo sandboard, melhor no fim da tarde, quando o calor diminui e o sol se põe no deserto. Também dá para contornar a lagoa a pé e visitar as vinícolas perto de Ica.',
    ),
    altitude: t('About 400 m', 'Unos 400 m', 'Cerca de 400 m'),
    season: t(
      'All year; very sunny from December to March',
      'Todo el año; mucho sol de diciembre a marzo',
      'O ano todo; muito sol de dezembro a março',
    ),
    access: t(
      'By road from Lima or Paracas, next to Ica',
      'Por carretera desde Lima o Paracas, junto a Ica',
      'Por estrada desde Lima ou Paracas, ao lado de Ica',
    ),
    stay: t('1 day', '1 día', '1 dia'),
  },
  {
    key: 'puno',
    image: 'uros',
    title: t('Puno & Lake Titicaca', 'Puno y el lago Titicaca', 'Puno e o lago Titicaca'),
    slug: same('puno'),
    excerpt: t(
      'The floating islands of the Uros and the communities of Lake Titicaca.',
      'Las islas flotantes de los Uros y las comunidades del lago Titicaca.',
      'As ilhas flutuantes dos Uros e as comunidades do lago Titicaca.',
    ),
    heading: t('Puno: life on Lake Titicaca', 'Puno: la vida en el lago Titicaca', 'Puno: a vida no lago Titicaca'),
    question: t(
      'How many days do you need in Puno?',
      '¿Cuántos días hacen falta en Puno?',
      'Quantos dias são necessários em Puno?',
    ),
    answer: t(
      'One or two. In one day you can visit the floating islands of the Uros and Taquile island by boat; with a second day you can sleep in a family home on Amantaní. Puno is at 3,800 m, so arrive already acclimatized.',
      'Uno o dos. En un día puede visitar en lancha las islas flotantes de los Uros y la isla Taquile; con un segundo día puede dormir en casa de una familia en Amantaní. Puno está a 3800 m: llegue ya aclimatado.',
      'Um ou dois. Em um dia dá para visitar de barco as ilhas flutuantes dos Uros e a ilha Taquile; com um segundo dia é possível dormir na casa de uma família em Amantaní. Puno fica a 3.800 m: chegue já aclimatado.',
    ),
    altitude: t('3,800 m', '3800 m', '3.800 m'),
    season: dry,
    access: t(
      'Flight to Juliaca, or by road from Cusco',
      'Vuelo a Juliaca, o por carretera desde Cusco',
      'Voo a Juliaca, ou por estrada desde Cusco',
    ),
    stay: t('1 to 2 days', 'De 1 a 2 días', 'De 1 a 2 dias'),
  },
  {
    key: 'arequipa',
    image: 'colca',
    title: t('Arequipa & Colca Canyon', 'Arequipa y el cañón del Colca', 'Arequipa e o cânion do Colca'),
    slug: same('arequipa'),
    excerpt: t(
      'The white city of volcanic stone and the flight of the condor over the Colca.',
      'La ciudad blanca de sillar y el vuelo del cóndor sobre el Colca.',
      'A cidade branca de pedra vulcânica e o voo do condor sobre o Colca.',
    ),
    heading: t(
      'Arequipa: the white city and the Colca Canyon',
      'Arequipa: la ciudad blanca y el cañón del Colca',
      'Arequipa: a cidade branca e o cânion do Colca',
    ),
    question: t(
      'How many days do you need in Arequipa?',
      '¿Cuántos días hacen falta en Arequipa?',
      'Quantos dias são necessários em Arequipa?',
    ),
    answer: t(
      'Plan three: one for the historic center and the Santa Catalina monastery, and two for the Colca Canyon, sleeping in the valley. Condors are usually seen in the morning from the Cruz del Cóndor viewpoint.',
      'Reserve tres: uno para el centro histórico y el monasterio de Santa Catalina, y dos para el cañón del Colca, durmiendo en el valle. Los cóndores suelen verse por la mañana desde el mirador Cruz del Cóndor.',
      'Reserve três: um para o centro histórico e o mosteiro de Santa Catalina, e dois para o cânion do Colca, dormindo no vale. Os condores costumam ser vistos pela manhã do mirante Cruz del Cóndor.',
    ),
    altitude: t('2,300 m in the city', '2300 m en la ciudad', '2.300 m na cidade'),
    season: dry,
    access: t(
      'Flight from Lima or Cusco, or by road from Puno',
      'Vuelo desde Lima o Cusco, o por carretera desde Puno',
      'Voo desde Lima ou Cusco, ou por estrada desde Puno',
    ),
    stay: t('3 days', '3 días', '3 dias'),
  },
]

/** Dirección de un destino, para los botones que llevan a él. */
export const placeUrl = (p: Localize, key: string) => {
  const place = places.find(item => item.key === key)
  if (!place) throw new Error(`Destino desconocido: ${key}`)
  return `${sectionUrl(p, 'destinations')}${p(place.slug)}/`
}

/** Cada destino es una categoría propia: sus tours la llevan como tema y aparecen solos en su página. */
export const placeCategories = (p: Localize): SeedContent['categories'] =>
  places.map(place => ({
    key: place.key,
    title: p(place.title),
    slug: p(place.slug),
    parent: 'destinations',
    image: place.image,
  }))

export const placeHubs = (p: Localize, common: Shared): SeedPage[] =>
  places.map(place => ({
    key: place.key,
    template: 'destination',
    category: place.key,
    categoryIndex: true,
    image: place.image,
    title: p(place.title),
    slug: p(place.slug),
    excerpt: p(place.excerpt),
    blocks: [
      {
        blockType: 'hero',
        image: place.image,
        heading: p(place.heading),
        text: p(place.excerpt),
        buttons: [{ label: common.talk, url: common.whatsapp }],
      },
      {
        blockType: 'rich-text',
        kicker: p(t('In short', 'En breve', 'Em resumo')),
        heading: p(place.question),
        body: [place.answer, ...(place.next ? [place.next] : [])].map(p),
      },
      {
        blockType: 'data-list',
        heading: p(t('At a glance', 'De un vistazo', 'Em resumo')),
        items: [
          { label: p(t('Altitude', 'Altitud', 'Altitude')), value: p(place.altitude) },
          { label: p(t('Best season', 'Mejor época', 'Melhor época')), value: p(place.season) },
          { label: p(t('Getting there', 'Cómo llegar', 'Como chegar')), value: p(place.access) },
          { label: p(t('Recommended stay', 'Estancia recomendada', 'Estadia recomendada')), value: p(place.stay) },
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
        heading: p(t('That visit this destination', 'Que visitan este destino', 'Que visitam este destino')),
      },
      guidesBlock(p),
      experiencesBlock(p, place.key),
    ],
  }))
