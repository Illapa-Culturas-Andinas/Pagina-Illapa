import type { Metadata } from 'next'
import { Notice } from '../../../components/ui/notice'
import { PageView } from '../../../components/page/page-view'
import { PreviewRefresh } from '../../../components/page/preview-refresh'
import { getPreview, getSite } from '../../../lib/cms'
import { messagesFor } from '../../../lib/messages'
import { marketOf, siteId } from '../../../lib/site'

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false } }

/**
 * Vista previa del borrador, renderizada por la web real y enmarcada por el CMS. La web
 * reenvía al CMS el enlace firmado que recibió; no guarda secretos ni cookies.
 */
export default async function Preview({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; token?: string; order?: string }>
}) {
  const site = await getSite().catch(() => null)
  const market = marketOf(site),
    text = messagesFor(market.locale)
  const { id = '', token = '', order } = await searchParams
  // `order` llega al probar una plantilla aún sin guardar: el CMS reordena solo esta vista.
  const preview = await getPreview(id, token, order).catch(() => null)
  // Cada despliegue solo muestra borradores de su propio sitio.
  if (!preview || preview.siteId !== siteId()) return <Notice title={text.preview} text={text.previewExpired} />
  return (
    <>
      <PreviewRefresh />
      {preview.draft && (
        <p className="preview-banner" role="status">
          {text.previewDraft}
        </p>
      )}
      <PageView page={preview.page} site={site} market={market} />
    </>
  )
}
