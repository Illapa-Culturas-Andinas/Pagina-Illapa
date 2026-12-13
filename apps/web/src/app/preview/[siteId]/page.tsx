import type { Metadata } from 'next'
import { Notice } from '../../../components/notice'
import { PageView } from '../../../components/page-view'
import { PreviewRefresh } from '../../../components/preview-refresh'
import { getPreview, getSite } from '../../../lib/cms'
import { messagesFor } from '../../../lib/messages'
import { marketById, markets } from '../../../lib/sites'

export const metadata: Metadata = { title: 'Preview', robots: { index: false, follow: false } }

/**
 * Vista previa del borrador, renderizada por la web real y enmarcada por el CMS. La web
 * reenvía al CMS el enlace firmado que recibió; no guarda secretos ni cookies.
 */
export default async function Preview({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: Promise<{ id?: string; token?: string }> }) {
  const market = marketById((await params).siteId) ?? markets[0]
  const text = messagesFor(market.locale)
  const { id = '', token = '' } = await searchParams
  const preview = await getPreview(id, token).catch(() => null)
  if (!preview || preview.siteId !== market.siteId) return <Notice title={text.preview} text={text.previewExpired} />
  const site = await getSite(market.siteId).catch(() => null)
  return <>
    <PreviewRefresh />
    {preview.draft && <p className="preview-banner" role="status">{text.previewDraft}</p>}
    <PageView page={preview.page} site={site} market={market} />
  </>
}
