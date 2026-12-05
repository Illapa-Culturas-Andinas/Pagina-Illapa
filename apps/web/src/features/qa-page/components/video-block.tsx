import type { PublicComponentV2 } from '../../../adapters/public-page-v2'
import styles from '../qa-page.module.css'

type Props = {
  component: Extract<PublicComponentV2, { type: 'video' }>
}

const safeVideoId = /^[A-Za-z0-9_-]+$/

function buildEmbedUrl(provider: 'youtube' | 'vimeo', videoId: string): string | null {
  if (!safeVideoId.test(videoId)) return null
  if (provider === 'youtube') {
    return `https://www.youtube-nocookie.com/embed/${videoId}`
  }
  return `https://player.vimeo.com/video/${videoId}`
}

export function VideoBlock({ component }: Props) {
  const embedUrl = buildEmbedUrl(component.provider, component.videoId)
  if (!embedUrl) return null

  return (
    <div className={styles.videoWrapper}>
      <iframe
        src={embedUrl}
        title={component.title}
        loading="lazy"
        className={styles.videoFrame}
      />
    </div>
  )
}
