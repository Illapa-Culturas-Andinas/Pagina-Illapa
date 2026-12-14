import type { ComponentType } from '../../../../../packages/contracts/content.ts'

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
      'logos',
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
    ],
  },
  {
    key: 'blog',
    name: 'Blog',
    description: 'Artículo de la guía de viaje.',
    slots: ['hero', 'rich-text', 'image', 'rich-text', 'table', 'cta', 'contact', 'page-cards'],
  },
]
