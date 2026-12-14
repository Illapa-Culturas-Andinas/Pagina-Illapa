import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './testimonials.css'

/** Opiniones de viajeros, con su valoración en estrellas. */
export const Testimonials: Block<'testimonials'> = ({ data, context }) => (
  <Section name="testimonials" title={data} lead={data.text} align={alignOf(context)}>
    <ul className="testimonials">
      {data.items.map((item, index) => (
        <li key={index}>
          <figure>
            {item.rating && (
              <p className="testimonials__rating" aria-label={`${item.rating} ${context.text.rating}`}>
                {'★'.repeat(item.rating)}
                <span aria-hidden="true">{'★'.repeat(5 - item.rating)}</span>
              </p>
            )}
            <blockquote>{item.quote}</blockquote>
            <figcaption>
              {item.image && <Picture image={item.image} />}
              <span>
                <strong>{item.author}</strong>
                {item.origin && (
                  <>
                    <br />
                    {item.origin}
                  </>
                )}
              </span>
            </figcaption>
          </figure>
        </li>
      ))}
    </ul>
  </Section>
)
