import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { cache } from 'react'
import { readPreviewPage } from '../../../adapters/preview-page'
import { getCmsOrigin } from '../../../adapters/public-page-v2'
import { PublicComposition } from '../../../features/qa-page/public-composition'
import styles from '../../../features/qa-page/qa-page.module.css'
import type { Locale } from '../../../i18n'
import { StripPreviewToken } from '../../../preview/strip-token'
import { marketPath } from '../../../sites/market-path'
import { sitesById } from '../../../sites/registry'
import type { SiteId } from '../../../sites/types'

/** HU-04 (RF-13) · Vista previa del borrador, renderizada con los mismos
 * componentes que la página pública.
 *
 * Solo responde a un token que el CMS acuñó para un editor con sesión; la web lo
 * reenvía al CMS y no decide nada por sí misma. Sin token válido no muestra
 * contenido. Nunca se indexa ni se cachea, y solo el CMS puede enmarcarla
 * (cabeceras en `src/proxy.ts`). */

type Props = { params: Promise<{ siteId: string }>; searchParams: Promise<{ token?: string | string[] }> }

const read = cache((siteId: string, token: string) => readPreviewPage(siteId, token))

const copy: Record<Locale, { badge: (version: string) => string; media: (count: number) => string; expired: string; unavailable: string; failed: string; title: string }> = {
  en: { badge: version => `Draft preview · saved version ${version} · not published`, media: count => `${count} media item(s) on this page are not published yet.`,
    expired: 'This preview has expired. Open it again from the CMS.', unavailable: 'The saved draft cannot be shown yet. Check the publication diagnostics in the CMS editor.',
    failed: 'The preview could not be loaded. Try again from the CMS.', title: 'Draft preview' },
  es: { badge: version => `Vista previa del borrador · versión guardada ${version} · sin publicar`, media: count => `${count} medio(s) de esta página aún no están publicados.`,
    expired: 'La vista previa caducó. Ábrala de nuevo desde el CMS.', unavailable: 'El borrador guardado todavía no se puede mostrar. Consulte el diagnóstico de publicación en el editor del CMS.',
    failed: 'No se pudo cargar la vista previa. Inténtelo de nuevo desde el CMS.', title: 'Vista previa del borrador' },
  pt: { badge: version => `Prévia do rascunho · versão salva ${version} · não publicada`, media: count => `${count} mídia(s) desta página ainda não foram publicadas.`,
    expired: 'A prévia expirou. Abra-a novamente a partir do CMS.', unavailable: 'O rascunho salvo ainda não pode ser exibido. Consulte o diagnóstico de publicação no editor do CMS.',
    failed: 'Não foi possível carregar a prévia. Tente novamente a partir do CMS.', title: 'Prévia do rascunho' },
}

async function resolve({ params, searchParams }: Props) {
  await connection()
  const { siteId } = await params
  if (!Object.hasOwn(sitesById, siteId)) notFound()
  const site = sitesById[siteId as SiteId]
  const { token } = await searchParams
  const result = typeof token === 'string' ? await read(site.id, token) : { status: 'expired' as const }
  return { site, result }
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { site, result } = await resolve(props)
  return { title: result.status === 'ready' ? result.preview.page.seo.title : copy[site.locale].title, robots: { index: false, follow: false } }
}

export default async function PreviewPage(props: Props) {
  const { site, result } = await resolve(props)
  const text = copy[site.locale]
  if (result.status !== 'ready') {
    return <main className={styles.main}>
      <StripPreviewToken />
      <p className={styles.qaBadge} role="status" data-preview-status={result.status}>{text[result.status]}</p>
    </main>
  }
  const { page, draft, unpublishedMedia } = result.preview
  const context = { locale: site.locale, cmsOrigin: getCmsOrigin(), href: (path: string) => marketPath(site, path) }
  return <main className={styles.main}>
    <StripPreviewToken />
    <p className={styles.qaBadge} role="note" data-preview-status="ready" data-preview-version={draft.versionId}>
      {text.badge(draft.versionId)}{unpublishedMedia > 0 ? ` · ${text.media(unpublishedMedia)}` : ''}
    </p>
    <article className={styles.article}>
      <header className={styles.header}>
        <h1>{page.title}</h1>
        {page.summary && <p className={styles.summary}>{page.summary}</p>}
      </header>
      <PublicComposition page={page} context={context} />
    </article>
  </main>
}
