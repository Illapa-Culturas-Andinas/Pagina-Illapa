import { Section } from '../../ui/section'
import { alignOf, type Block } from '../types'
import './video.css'

const players = {
  youtube: (id: string) => `https://www.youtube-nocookie.com/embed/${id}`,
  vimeo: (id: string) => `https://player.vimeo.com/video/${id}`,
}

/** Vídeo de YouTube (sin cookies) o Vimeo. El CMS solo entrega su identificador. */
export const Video: Block<'video'> = ({ data, context }) => (
  <Section name="video" title={data} align={alignOf(context)}>
    <div className="video">
      <iframe
        title={data.title}
        loading="lazy"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        allow="encrypted-media; picture-in-picture"
        src={players[data.provider](data.videoId)}
      />
    </div>
  </Section>
)
