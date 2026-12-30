import { Picture } from '../../ui/picture'
import type { Block } from '../types'
import './image.css'

/** Una imagen con su pie. */
export const ImageBlock: Block<'image'> = ({ data }) =>
  data.image ? (
    <figure className="figure wrap">
      <Picture image={data.image} sizes="100vw" />
      {data.caption && <figcaption>{data.caption}</figcaption>}
    </figure>
  ) : null
