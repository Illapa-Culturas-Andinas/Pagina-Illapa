import type { ReactNode } from 'react'
import type { ComponentOf, ComponentType, PublicPage, PublicSite, TourFacts } from '@platform/contracts/content'
import type { Messages } from '../../lib/messages'
import type { Market } from '../../lib/site'
import type { Crumb } from '../../lib/trail'
import type { PageKind } from '../page/layout'

/** Dónde se pinta un componente: a todo el ancho, en la columna de contenido o en la barra lateral. */
export type Placement = 'full' | 'column' | 'aside'

/** Lo que un componente necesita saber de su entorno, además de sus propios datos. */
export type BlockContext = {
  market: Market
  text: Messages
  /** Primer componente de la página: su título es el `h1`. */
  first: boolean
  /** Primer texto de su columna: es la sección «Detalles» a la que lleva el índice del tour. */
  details: boolean
  placement: Placement
  site: { whatsapp?: string; email?: string; social: PublicSite['social'] }
  /** Origen público de la API de consultas; sin él, el contacto va por WhatsApp. */
  apiUrl?: string
  /** Clave pública de la comprobación contra robots; sin ella, está desactivada. */
  turnstileKey?: string
  page: Pick<PublicPage, 'template' | 'path' | 'title' | 'category' | 'publishedAt' | 'pagination'> & {
    /** Forma de la página (portada, tour, artículo, listado…): de ella depende el aspecto de algunos componentes. */
    kind: PageKind
    /** Camino desde la portada, para las migas de pan. */
    trail: Crumb[]
    /** Datos del tour de esta página, si los tiene: los reutilizan la portada y el contacto. */
    facts?: TourFacts
    /** Fecha fija de una campaña, ya escrita: sustituye al calendario. */
    departure?: string
    /** Texto de resumen de un tour (su `id`): bajo su título va la ruta. */
    overview?: string
    /** La página lleva un mapa que no es de Google: junto a él no pueden ir reseñas de Google Maps. */
    otherMap: boolean
  }
}

export type Block<T extends ComponentType> = (props: { data: ComponentOf<T>; context: BlockContext }) => ReactNode

/** En las columnas de contenido los títulos van a la izquierda; a todo el ancho, centrados. */
export const alignOf = (context: BlockContext) => (context.placement === 'full' ? 'center' : 'start')
