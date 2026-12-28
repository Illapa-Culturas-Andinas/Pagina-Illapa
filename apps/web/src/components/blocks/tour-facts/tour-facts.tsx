import { nightCount } from '../../../lib/messages'
import type { IconName } from '@platform/contracts/content'
import { Icon } from '../../ui/icon'
import type { Block } from '../types'
import { TourRoute } from './tour-route'
import './tour-facts.css'

/** Barra de datos del tour, montada sobre el borde inferior de la portada. */
export const TourFacts: Block<'tour-facts'> = ({ data, context }) => {
  const { text, site } = context
  const items: { icon: IconName; value?: string; label: string }[] = [
    { icon: 'bed', value: data.nights ? nightCount(data.nights, text) : undefined, label: text.accommodation },
    { icon: 'travelers', value: data.groupSize, label: text.group },
    { icon: 'mountain', value: data.maxAltitude, label: text.altitude },
    { icon: 'hiker', value: data.difficulty, label: text.difficulty },
  ]
  const shown = items.filter(item => item.value)
  return (
    <section className="tour-facts">
      <div className="wrap">
        <div className="tour-facts__bar">
          <dl>
            {shown.map(item => (
              <div key={item.label}>
                <Icon name={item.icon} />
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
          {site.whatsapp && (
            <a
              className="button button--solid button--upper"
              href={`https://wa.me/${site.whatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="whatsapp" />
              {text.talk}
            </a>
          )}
        </div>
        {/* La ruta va bajo el título del resumen; aquí solo si el tour no tiene resumen. */}
        {data.route && !context.page.overview && <TourRoute route={data.route} text={text} />}
      </div>
    </section>
  )
}
