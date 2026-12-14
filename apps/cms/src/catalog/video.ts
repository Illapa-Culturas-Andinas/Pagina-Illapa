import { l } from '../shared/i18n.ts'
import { define } from './shared/define.ts'
import { text, title } from './shared/fields.ts'
import * as read from './shared/values.ts'

const youtube =
  /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})(?:[?&#].*)?$/
const vimeo = /^https:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d{6,12})(?:[?#].*)?$/

/** Solo YouTube y Vimeo, y solo su identificador: el editor nunca aporta HTML ni iframes. */
export function parseVideo(url: unknown): { provider: 'youtube' | 'vimeo'; videoId: string } | null {
  const value = read.str(url)
  if (!value) return null
  const onYoutube = youtube.exec(value)
  if (onYoutube) return { provider: 'youtube', videoId: onYoutube[1] }
  const onVimeo = vimeo.exec(value)
  return onVimeo ? { provider: 'vimeo', videoId: onVimeo[1] } : null
}

/** Vídeo de YouTube o Vimeo. */
export const video = define<'video'>({
  label: l('Vídeo', 'Video', 'Vídeo'),
  fields: [
    title,
    text('url', l('Dirección del vídeo', 'Video address', 'Endereço do vídeo'), {
      admin: { description: l('Enlace de YouTube o Vimeo.', 'YouTube or Vimeo link.', 'Link do YouTube ou Vimeo.') },
    }),
    text('title', l('Título descriptivo', 'Descriptive title', 'Título descritivo')),
  ],
  project: block => {
    const parsed = parseVideo(block.url)
    if (!parsed) return null
    return { ...read.titled(block), ...parsed, title: read.str(block.title) ?? read.str(block.heading) ?? 'Video' }
  },
})
