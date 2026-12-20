import type { ApiConfig } from '../../core/config.js'
import { indexNowPayload, notifyIndexNow } from './indexnow.client.js'
import { revalidateWeb } from './web.client.js'
import type { ContentChanged } from './webhooks.contract.js'

type Options = { request?: typeof fetch; pauseMs?: number }

/** Lo que se deriva de un aviso del CMS: aquí vive el trabajo, no en el CMS. */
export class WebhooksService {
  constructor(
    private readonly config: Pick<ApiConfig, 'webUrls' | 'revalidateSecret' | 'indexNowKey'>,
    private readonly options: Options = {},
  ) {}

  /**
   * El contenido público cambió: cada web descarta su caché y los buscadores reciben las
   * direcciones recién publicadas. Devuelve la promesa del trabajo; quien atiende la petición no la espera.
   */
  async contentChanged(event: ContentChanged): Promise<void> {
    const { webUrls, revalidateSecret, indexNowKey } = this.config
    const webs = revalidateSecret
      ? webUrls.map(async url => {
          if (!(await revalidateWeb(url, revalidateSecret, this.options)))
            console.warn(`[web] ${url} no confirmó el aviso de contenido nuevo; lo verá al caducar su caché.`)
        })
      : []
    const engines = event.published.map(async site => {
      const payload = indexNowPayload(site.siteUrl, site.urls, indexNowKey ?? null)
      if (payload) await notifyIndexNow(payload, this.options.request)
    })
    await Promise.all([...webs, ...engines])
  }
}
