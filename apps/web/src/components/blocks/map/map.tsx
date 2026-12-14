import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './map.css'

const osm = 'https://www.openstreetmap.org'

/** Mapa de OpenStreetMap con el lugar marcado: un marco, sin guiones de terceros. */
export const MapBlock: Block<'map'> = ({ data, context }) => {
  const { latitude, longitude, zoom } = data
  const span = 360 / 2 ** zoom
  const box = [longitude - span, latitude - span / 2, longitude + span, latitude + span / 2]
    .map(value => value.toFixed(5))
    .join(',')
  const title = data.label ?? data.heading ?? context.text.map
  return (
    <Section name="map" title={data} lead={data.text} align={alignOf(context)}>
      <div className="map">
        <iframe
          title={title}
          loading="lazy"
          referrerPolicy="no-referrer"
          src={`${osm}/export/embed.html?bbox=${box}&layer=mapnik&marker=${latitude},${longitude}`}
        />
        <a
          href={`${osm}/?mlat=${latitude}&mlon=${longitude}#map=${zoom}/${latitude}/${longitude}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {context.text.map}
          {data.label ? `: ${data.label}` : ''}
        </a>
      </div>
    </Section>
  )
}
