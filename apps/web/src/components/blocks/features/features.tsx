import { hrefOf } from '../../../lib/site'
import { Action, externalProps } from '../../ui/action'
import { Icon } from '../../ui/icon'
import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './features.css'

/**
 * Destacados con imagen. «overlay» es un mosaico con el texto sobre la foto; «cards»,
 * historias como en una revista: la primera en grande y las demás en lista.
 */
export const Features: Block<'features'> = ({ data, context }) => {
  if (data.style === 'cards') {
    return (
      <Section name="features" title={data} lead={data.text} align={alignOf(context)} surface>
        <ul className="feature-stories">
          {data.items.map((item, index) => (
            <li key={index} className="feature-story">
              {item.image && (
                <div className="feature-story__media">
                  <Picture image={item.image} />
                </div>
              )}
              <div className="feature-story__body">
                <h3>
                  {item.link ? (
                    <a href={hrefOf(item.link.url)} {...externalProps(item.link.url)}>
                      {item.title}
                    </a>
                  ) : (
                    item.title
                  )}
                </h3>
                {item.text && <p>{item.text}</p>}
                {/* Toda la historia se pulsa desde el título: esta línea solo lo deja ver. */}
                {item.link && (
                  <span className="feature-story__more" aria-hidden="true">
                    {item.link.label}
                    <Icon name="arrow" />
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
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
