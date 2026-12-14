import { Action } from '../../ui/action'
import { Carousel } from '../../ui/carousel'
import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './features.css'

/**
 * Destacados con imagen. «overlay» es un mosaico con el texto sobre la foto; «cards», un
 * carrusel de tarjetas con su enlace.
 */
export const Features: Block<'features'> = ({ data, context }) => {
  const { text } = context
  if (data.style === 'cards') {
    return (
      <Section name="features" title={data} lead={data.text} align={alignOf(context)} surface>
        <Carousel labels={{ previous: text.previous, next: text.next }} className="feature-cards">
          {data.items.map((item, index) => (
            <li key={index} className="feature-card">
              <div className="feature-card__media">
                {item.image && <Picture image={item.image} />}
                <h3>{item.title}</h3>
              </div>
              {item.text && <p>{item.text}</p>}
              {item.link && <Action link={item.link} arrow className="button--upper" />}
            </li>
          ))}
        </Carousel>
      </Section>
    )
  }
  return (
    <Section name="features" title={data} lead={data.text} align={alignOf(context)}>
      <ul className="feature-mosaic">
        {data.items.map((item, index) => (
          <li key={index} className={item.image ? undefined : 'feature-mosaic__plain'}>
            {item.image && <Picture image={item.image} />}
            <div>
              <h3>{item.title}</h3>
              {item.text && <p>{item.text}</p>}
              {item.link && <Action link={item.link} variant="ghost" arrow />}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  )
}
