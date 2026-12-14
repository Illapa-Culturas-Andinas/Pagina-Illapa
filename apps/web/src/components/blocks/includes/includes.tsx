import { Icon } from '../../ui/icon'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './includes.css'

/** Qué incluye el servicio (lista con marcas) y qué no (recuadro aparte). */
export const Includes: Block<'includes'> = ({ data, context }) => {
  const { text } = context
  return (
    <Section
      name="includes"
      id="included"
      title={{ kicker: data.kicker, heading: data.heading ?? text.included }}
      align={alignOf(context)}
    >
      {data.text && <p className="includes__lead">{data.text}</p>}
      {data.included.length > 0 && (
        <ul className="includes__yes">
          {data.included.map((item, index) => (
            <li key={index}>
              <Icon name="check" />
              {item}
            </li>
          ))}
        </ul>
      )}
      {data.excluded.length > 0 && (
        <div className="includes__no">
          <h3>{text.excluded}</h3>
          <ul>
            {data.excluded.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  )
}
