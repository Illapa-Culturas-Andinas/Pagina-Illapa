import { alignOf, type Block } from '../types'
import { ReviewsPanel } from './reviews-panel'

/**
 * Reseñas de Google Maps o de Tripadvisor. El servidor no las conoce ni las pinta: sus condiciones
 * prohíben que el texto esté en el HTML de la página. Las pide el navegador a la API al acercarse
 * el recuadro a la pantalla (docs/integraciones).
 */
export const Reviews: Block<'reviews'> = ({ data, context }) => {
  if (!context.apiUrl) return null
  // El contenido de Google Places no puede acompañar a un mapa que no sea de Google.
  if (data.source === 'google' && context.page.otherMap) return null
  return (
    <ReviewsPanel
      apiUrl={context.apiUrl}
      source={data.source}
      place={data.place}
      count={data.count}
      locale={context.market.locale}
      title={{ kicker: data.kicker, heading: data.heading }}
      lead={data.text}
      align={alignOf(context)}
      text={context.text}
    />
  )
}
