import { Carousel } from '../../ui/carousel'
import { Picture } from '../../ui/picture'
import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './gallery.css'

/** Galería de imágenes en carrusel. */
export const Gallery: Block<'gallery'> = ({ data, context }) => (
  <Section name="gallery" title={data} align={alignOf(context)}>
    <Carousel labels={{ previous: context.text.previous, next: context.text.next }} className="gallery">
      {data.images.map((image, index) => (
        <li key={index}>
          <Picture image={image} />
        </li>
      ))}
    </Carousel>
  </Section>
)
