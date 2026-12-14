import { Notice } from '../../components/ui/notice'
import { getSite } from '../../lib/cms'
import { messagesFor } from '../../lib/messages'
import { marketOf } from '../../lib/site'

/** Página no encontrada, en el idioma del sitio. */
export default async function NotFound() {
  const text = messagesFor(marketOf(await getSite().catch(() => null)).locale)
  return <Notice title={text.notFound} text={text.notFoundText} action={{ label: text.backHome, url: '/' }} />
}
