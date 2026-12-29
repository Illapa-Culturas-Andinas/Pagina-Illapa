import type { ComponentType } from '@platform/contracts/content'

/** Plantillas globales: qué componentes lleva cada tipo de página y en qué orden. */
export const templates: { key: string; name: string; description: string; slots: ComponentType[] }[] = [
  {
    key: 'home',
    name: 'Home',
    description: 'Página de inicio de cada sitio.',
    slots: [
      'hero',
      'rich-text',
      'stats',
      'campaigns',
      'logos',
      // Más vendidos, destinos, trekking y paquetes.
      'page-cards',
      'page-cards',
      'page-cards',
      'page-cards',
      'cta',
      'features',
      'features',
      'page-cards',
      'testimonials',
      'logos',
      'logos',
    ],
  },
  {
    key: 'tour',
    name: 'Tour',
    description: 'Ficha de un tour: datos, itinerario, qué incluye, preguntas y contacto.',
    slots: [
      'hero',
      'tour-facts',
      'rich-text',
      'list',
      'itinerary',
      'includes',
      'pricing',
      'gallery',
      'map',
      'faq',
      'contact',
      'page-cards',
      // Guías de viaje relacionadas.
      'page-cards',
    ],
  },
  {
    key: 'destination',
    name: 'Destino',
    description: 'Página pilar de un destino: reúne sola sus tours, atractivos y guías.',
    slots: ['hero', 'rich-text', 'data-list', 'page-cards', 'page-cards', 'page-cards', 'page-cards', 'faq'],
  },
  {
    key: 'experience',
    name: 'Experiencia',
    description: 'Página pilar de una forma de viajar: reúne sus tours, destinos y guías.',
    slots: ['hero', 'rich-text', 'data-list', 'page-cards', 'page-cards', 'page-cards', 'faq'],
  },
  {
    key: 'tour-hub',
    name: 'Selección de tours',
    description: 'Página comercial de un lugar o tema: compara sus tours y lleva a cotizar.',
    slots: ['hero', 'rich-text', 'page-cards', 'table', 'page-cards', 'page-cards', 'faq'],
  },
  {
    key: 'campaigns',
    name: 'Campañas',
    description:
      'Página fija de ofertas: campañas activas con fecha de salida, y tours para quien prefiere otra fecha.',
    slots: ['hero', 'campaigns', 'rich-text', 'page-cards', 'page-cards', 'page-cards', 'faq'],
  },
  {
    key: 'attraction',
    name: 'Atractivo',
    description: 'Ficha de un lugar: qué es, datos prácticos, mapa y tours que lo visitan.',
    slots: ['hero', 'rich-text', 'data-list', 'gallery', 'map', 'faq', 'contact', 'page-cards'],
  },
  {
    key: 'culture',
    name: 'Cultura',
    description: 'Artículo sobre cultura, historia o gastronomía.',
    slots: ['hero', 'rich-text', 'image', 'rich-text', 'faq', 'contact', 'page-cards'],
  },
  {
    key: 'festivity',
    name: 'Festividad',
    description: 'Una fiesta o celebración: fechas, dónde verla y tours relacionados.',
    slots: ['hero', 'rich-text', 'data-list', 'image', 'rich-text', 'faq', 'contact', 'page-cards'],
  },
  {
    key: 'blog',
    name: 'Guía de viaje',
    description: 'Artículo práctico de la guía de viaje: responde una pregunta concreta.',
    slots: ['hero', 'rich-text', 'image', 'rich-text', 'table', 'faq', 'cta', 'contact', 'page-cards', 'page-cards'],
  },
  {
    key: 'page',
    name: 'Página',
    description: 'Página sencilla de texto con contacto: legales, quiénes somos, proyectos.',
    slots: ['rich-text', 'contact'],
  },
  {
    key: 'about',
    name: 'Nosotros',
    description: 'Presentación de la empresa: texto, equipo con fotos y contacto.',
    slots: ['rich-text', 'team', 'contact'],
  },
  {
    key: 'claims',
    name: 'Libro de reclamaciones',
    description: 'Texto de presentación; la web añade debajo el formulario de la hoja de reclamación.',
    slots: ['rich-text'],
  },
]
