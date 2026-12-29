import type { Component, ComponentType } from '@platform/contracts/content'
import { Campaigns } from './campaigns/campaigns'
import { Contact } from './contact/contact'
import { Cta } from './cta/cta'
import { DataList } from './data-list/data-list'
import { Faq } from './faq/faq'
import { Features } from './features/features'
import { Gallery } from './gallery/gallery'
import { Hero } from './hero/hero'
import { ImageBlock } from './image/image'
import { Includes } from './includes/includes'
import { Itinerary } from './itinerary/itinerary'
import { List } from './list/list'
import { Logos } from './logos/logos'
import { MapBlock } from './map/map'
import { PageCards } from './page-cards/page-cards'
import { Pricing } from './pricing/pricing'
import { Reviews } from './reviews/reviews'
import { RichTextBlock } from './rich-text/rich-text'
import { Stats } from './stats/stats'
import { Table } from './table/table'
import { Team } from './team/team'
import { Testimonials } from './testimonials/testimonials'
import { TourFacts } from './tour-facts/tour-facts'
import type { Block, BlockContext } from './types'
import { Video } from './video/video'

/**
 * Un componente de presentación por cada tipo del catálogo del CMS, cada uno en su carpeta
 * con su hoja de estilos. El CMS decide qué componentes lleva la página, en qué orden y con
 * qué datos; aquí solo se decide cómo se ven.
 *
 * Añadir un tipo: su entrada en el contrato, su archivo en el catálogo del CMS y su carpeta aquí.
 */
const registry: { [T in ComponentType]: Block<T> } = {
  hero: Hero,
  'rich-text': RichTextBlock,
  stats: Stats,
  logos: Logos,
  features: Features,
  'page-cards': PageCards,
  cta: Cta,
  'tour-facts': TourFacts,
  list: List,
  itinerary: Itinerary,
  includes: Includes,
  gallery: Gallery,
  faq: Faq,
  image: ImageBlock,
  contact: Contact,
  testimonials: Testimonials,
  pricing: Pricing,
  map: MapBlock,
  video: Video,
  table: Table,
  'data-list': DataList,
  team: Team,
  campaigns: Campaigns,
  reviews: Reviews,
}

/** Pinta una lista de componentes en el orden recibido. `h1` es el que lleva el título principal de la página. */
export function Blocks({
  components,
  context,
  h1,
}: {
  components: Component[]
  context: Omit<BlockContext, 'first' | 'details'>
  h1?: string
}) {
  // El índice del tour lleva al primer texto; un ancla no se puede repetir en la página.
  const details = components.find(component => component.type === 'rich-text')?.id
  return (
    <>
      {components.map(component => {
        const Render = registry[component.type] as Block<ComponentType> | undefined
        // Un tipo que esta versión de la web aún no conoce se omite, no rompe la página.
        if (!Render) return null
        return (
          <Render
            key={component.id}
            data={component}
            context={{ ...context, first: component.id === h1, details: component.id === details }}
          />
        )
      })}
    </>
  )
}
