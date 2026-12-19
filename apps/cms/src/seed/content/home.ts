import { t, type Localize, type SeedPage } from './types.ts'
import type { Shared } from './shared.ts'

/** Portada de cada sitio. */
export function home(p: Localize, common: Shared): SeedPage {
  const { whatsapp } = common
  const page: SeedPage = {
    key: 'home',
    template: 'home',
    home: true,
    image: 'machuPicchu',
    title: p(t('Illapa Andean Cultures', 'Illapa Culturas Andinas', 'Illapa Culturas Andinas')),
    excerpt: p(
      t(
        'Exclusive and personalized travel packages in the best destinations of Peru.',
        'Paquetes de viaje exclusivos y personalizados en los mejores destinos del Perú.',
        'Pacotes de viagem exclusivos e personalizados nos melhores destinos do Peru.',
      ),
    ),
    blocks: [
      {
        blockType: 'hero',
        image: 'machuPicchu',
        heading: p(
          t(
            'Explore the wonders of Cusco and Peru on a cultural journey',
            'Explore las maravillas de Cusco y del Perú en un viaje cultural',
            'Explore as maravilhas de Cusco e do Peru em uma viagem cultural',
          ),
        ),
        text: p(
          t(
            "Live a unique experience with our exclusive and personalized packages in Peru's best destinations.",
            'Viva una experiencia única con nuestros paquetes exclusivos y personalizados en los mejores destinos del Perú.',
            'Viva uma experiência única com nossos pacotes exclusivos e personalizados nos melhores destinos do Peru.',
          ),
        ),
        buttons: [
          { label: p(t('Contact sales', 'Contactar a ventas', 'Falar com vendas')), url: whatsapp },
          { label: p(t('View tours', 'Ver tours', 'Ver passeios')), url: '/tours/' },
        ],
      },
      {
        blockType: 'rich-text',
        kicker: p(t('Travel with', 'Viaje con', 'Viaje com a')),
        heading: 'Illapa Culturas Andinas',
        body: [
          p(
            t(
              'We are a travel agency specialized in authentic experiences in Peru. For more than 25 years we have designed tailor-made trips — cultural tourism, nature and adventure — working with local communities and responsible tourism.',
              'Somos una agencia de viajes especializada en experiencias auténticas en el Perú. Desde hace más de 25 años diseñamos viajes a medida —turismo cultural, naturaleza y aventura— junto a comunidades locales y con turismo responsable.',
              'Somos uma agência de viagens especializada em experiências autênticas no Peru. Há mais de 25 anos criamos viagens sob medida — turismo cultural, natureza e aventura — junto a comunidades locais e com turismo responsável.',
            ),
          ),
        ],
      },
      {
        blockType: 'stats',
        items: [
          {
            icon: 'travelers',
            value: '+50 k',
            label: p(t('Travelers served', 'Viajeros atendidos', 'Viajantes atendidos')),
          },
          {
            icon: 'calendar',
            value: '+25',
            label: p(t('Years of experience', 'Años de experiencia', 'Anos de experiência')),
          },
          {
            icon: 'shield',
            value: '99%',
            label: p(t('Safety & comfort', 'Seguridad y comodidad', 'Segurança e conforto')),
          },
          { icon: 'route', value: '+10', label: p(t('Exclusive routes', 'Rutas exclusivas', 'Rotas exclusivas')) },
        ],
      },
      {
        blockType: 'campaigns',
        kicker: p(t('Find your next getaway', 'Encuentra tu próxima escapada', 'Encontre sua próxima escapada')),
        heading: p(t('Active campaigns', 'Campañas activas', 'Campanhas ativas')),
        text: p(
          t(
            'Fixed departures with limited spots.',
            'Salidas confirmadas con cupos limitados.',
            'Saídas confirmadas com vagas limitadas.',
          ),
        ),
        items: [
          {
            image: 'citadel',
            badge: p(t('Offer', 'Oferta', 'Oferta')),
            name: p(t('Machu Picchu & Sacred Valley', 'Machu Picchu y Valle Sagrado', 'Machu Picchu e Vale Sagrado')),
            destinations: p(
              t(
                'Cusco · Sacred Valley · Machu Picchu',
                'Cusco · Valle Sagrado · Machu Picchu',
                'Cusco · Vale Sagrado · Machu Picchu',
              ),
            ),
            days: 5,
            nights: 4,
            departure: '2027-03-15T12:00:00.000Z',
            price: 890,
            currency: 'USD',
            modality: p(t('Group', 'Grupal', 'Em grupo')),
            availability: p(t('6 spots left', 'Quedan 6 cupos', 'Restam 6 vagas')),
            rating: 4.9,
            included: [
              { text: p(t('Hotels', 'Hoteles', 'Hotéis')) },
              { text: p(t('Train', 'Tren', 'Trem')) },
              { text: p(t('Guide', 'Guía', 'Guia')) },
              { text: p(t('Entrance fees', 'Entradas', 'Ingressos')) },
            ],
            primary: { label: p(t('Book now', 'Reservar', 'Reservar')), url: whatsapp },
            secondary: { label: p(t('View details', 'Ver detalles', 'Ver detalhes')), url: '/tours/' },
          },
          {
            image: 'vinicunca',
            badge: p(t('Last spots', 'Últimos cupos', 'Últimas vagas')),
            name: p(t('Rainbow Mountain trek', 'Trekking a la Montaña de Colores', 'Trekking à Montanha Colorida')),
            destinations: p(t('Cusco · Vinicunca', 'Cusco · Vinicunca', 'Cusco · Vinicunca')),
            days: 3,
            nights: 2,
            departure: '2027-04-08T12:00:00.000Z',
            price: 420,
            currency: 'USD',
            modality: p(t('Private', 'Privado', 'Privado')),
            availability: p(t('2 spots left', 'Quedan 2 cupos', 'Restam 2 vagas')),
            rating: 4.8,
            included: [
              { text: p(t('Transport', 'Transporte', 'Transporte')) },
              { text: p(t('Meals', 'Comidas', 'Refeições')) },
              { text: p(t('Guide', 'Guía', 'Guia')) },
            ],
            primary: { label: p(t('Book now', 'Reservar', 'Reservar')), url: whatsapp },
            secondary: { label: p(t('View details', 'Ver detalles', 'Ver detalhes')), url: '/tours/' },
          },
        ],
      },
      {
        blockType: 'logos',
        heading: p(t('Certifications', 'Certificaciones', 'Certificações')),
        items: [
          { name: 'Safe Travels', image: 'safeTravel' },
          { name: 'ISO 9001', image: 'iso9001' },
          { name: 'TourCert', image: 'tourCert' },
          { name: 'IATA', image: 'iata' },
        ],
      },
      {
        blockType: 'page-cards',
        style: 'tours',
        layout: 'grid',
        badge: p(t('Best', 'Top', 'Top')),
        kicker: p(t('Our best', 'Nuestros tours', 'Nossos passeios')),
        heading: p(t('Selling tours', 'Más vendidos', 'Mais vendidos')),
        text: p(
          t(
            'Traveler favorites: our most requested experiences.',
            'Los favoritos de los viajeros: nuestras experiencias más solicitadas.',
            'Os favoritos dos viajantes: nossas experiências mais solicitadas.',
          ),
        ),
        pages: ['cusco-7', 'salkantay-4'],
        more: { label: p(t('View all tours', 'Ver todos los tours', 'Ver todos os passeios')), url: '/tours/' },
      },
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'grid',
        kicker: p(t('Where to go', 'A dónde ir', 'Para onde ir')),
        heading: p(t('Destinations in Peru', 'Destinos del Perú', 'Destinos do Peru')),
        pages: ['cusco'],
      },
      // Estos dos grupos se rellenan solos con los tours de su categoría.
      {
        blockType: 'page-cards',
        source: 'auto',
        autoFrom: 'category',
        autoCategory: 'trekking',
        style: 'tours',
        layout: 'carousel',
        kicker: p(t('On foot', 'A pie', 'A pé')),
        heading: p(t('Trekking tours', 'Tours de trekking', 'Passeios de trekking')),
      },
      {
        blockType: 'page-cards',
        source: 'auto',
        autoFrom: 'category',
        autoCategory: 'cultural',
        style: 'tours',
        layout: 'carousel',
        kicker: p(t('Living culture', 'Cultura viva', 'Cultura viva')),
        heading: p(t('Cultural tours', 'Tours culturales', 'Passeios culturais')),
      },
      {
        blockType: 'cta',
        image: 'vinicunca',
        heading: p(t('Feel the spirit of the Andes', 'Sienta el espíritu de los Andes', 'Sinta o espírito dos Andes')),
        text: p(
          t(
            'Walk the land of the Pachamama and the Inca Empire with people who live there.',
            'Recorra la tierra de la Pachamama y del Imperio inca con quienes viven en ella.',
            'Percorra a terra da Pachamama e do Império Inca com quem vive nela.',
          ),
        ),
        button: { label: p(t('Begin your journey', 'Empiece su viaje', 'Comece sua viagem')), url: whatsapp },
      },
      {
        blockType: 'features',
        style: 'overlay',
        kicker: p(t('Why', 'Por qué', 'Por que')),
        heading: p(t('Travel with us', 'Viajar con nosotros', 'Viajar conosco')),
        items: [
          {
            image: 'quality',
            title: p(t('Quality control', 'Control de calidad', 'Controle de qualidade')),
            text: p(
              t(
                'We vet every hotel, transport service and activity.',
                'Evaluamos cada hotel, transporte y actividad.',
                'Avaliamos cada hotel, transporte e atividade.',
              ),
            ),
          },
          {
            image: 'tailorMade',
            title: p(t('Tailor-made trips', 'Viajes a medida', 'Viagens sob medida')),
            text: p(
              t(
                'Flexible itineraries built around your interests and energy.',
                'Itinerarios flexibles según sus intereses y su ritmo.',
                'Itinerários flexíveis conforme seus interesses e seu ritmo.',
              ),
            ),
          },
          {
            image: 'guides',
            title: p(t('Passionate guides', 'Guías apasionados', 'Guias apaixonados')),
            text: p(
              t(
                'Local storytellers who know every corner.',
                'Narradores locales que conocen cada rincón.',
                'Contadores de histórias locais que conhecem cada canto.',
              ),
            ),
          },
          {
            image: 'community',
            title: p(t('Respect for the community', 'Respeto por la comunidad', 'Respeito pela comunidade')),
            text: p(
              t(
                'Direct partnerships with local families and fair wages.',
                'Alianzas directas con familias locales y salarios justos.',
                'Parcerias diretas com famílias locais e salários justos.',
              ),
            ),
          },
          {
            image: 'environment',
            title: p(t('Respect for the environment', 'Respeto por el ambiente', 'Respeito pelo meio ambiente')),
            text: p(
              t(
                'Sustainable practices that protect the Andean ecosystem.',
                'Prácticas sostenibles que protegen el ecosistema andino.',
                'Práticas sustentáveis que protegem o ecossistema andino.',
              ),
            ),
          },
        ],
      },
      {
        blockType: 'features',
        style: 'cards',
        kicker: p(t('Our commitments', 'Nuestros compromisos', 'Nossos compromissos')),
        heading: p(
          t('With society and the environment', 'Con la sociedad y el ambiente', 'Com a sociedade e o meio ambiente'),
        ),
        items: [
          {
            image: 'citadel',
            title: p(
              t(
                'One million trees for Machu Picchu',
                'Un millón de árboles para Machu Picchu',
                'Um milhão de árvores para Machu Picchu',
              ),
            ),
          },
          {
            image: 'community',
            title: p(t('Improved rural housing', 'Vivienda rural mejorada', 'Moradia rural melhorada')),
          },
          {
            image: 'environment',
            title: p(
              t(
                'Native plant botanical garden in Zurite',
                'Jardín botánico de plantas nativas en Zurite',
                'Jardim botânico de plantas nativas em Zurite',
              ),
            ),
          },
        ],
      },
      {
        blockType: 'page-cards',
        style: 'posts',
        layout: 'carousel',
        kicker: p(t('Travel guide', 'Guía de viaje', 'Guia de viagem')),
        heading: p(t('Discover Peru with Illapa', 'Descubra el Perú con Illapa', 'Descubra o Peru com a Illapa')),
        pages: ['vistadome', 'what-to-bring'],
        more: { label: p(t('Visit the travel guide', 'Ver la guía de viaje', 'Ver o guia de viagem')), url: '/blog/' },
      },
      // Testimonios de muestra: se sustituyen por opiniones reales antes de publicar el sitio.
      {
        blockType: 'testimonials',
        kicker: p(t('Our travelers', 'Nuestros viajeros', 'Nossos viajantes')),
        heading: p(t('They think', 'Opinan', 'Opinam')),
        items: [1, 2, 3].map(index => ({
          quote: p(
            t(
              'Sample text: replace it with the real review of a traveler.',
              'Texto de ejemplo: sustitúyalo por la opinión real de un viajero.',
              'Texto de exemplo: substitua pela opinião real de um viajante.',
            ),
          ),
          author: p(t(`Traveler name ${index}`, `Nombre del viajero ${index}`, `Nome do viajante ${index}`)),
          origin: p(t('Country', 'País', 'País')),
          rating: 5,
        })),
      },
      {
        blockType: 'logos',
        heading: p(t('Our partners', 'Nuestros socios', 'Nossos parceiros')),
        items: [
          { name: 'TourCert', image: 'tourCert' },
          { name: 'IATA', image: 'iata' },
        ],
      },
      {
        blockType: 'logos',
        heading: p(t('Our certifications', 'Nuestras certificaciones', 'Nossas certificações')),
        items: [
          { name: 'ISO 9001', image: 'iso9001' },
          { name: 'Safe Travels', image: 'safeTravel' },
        ],
      },
    ],
  }
  return page
}
