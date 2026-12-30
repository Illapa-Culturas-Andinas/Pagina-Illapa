import type { ImagesConfig } from './config.js'

/** Dominios en los que iLoveIMG atiende cada tarea: la clave no se envía a ningún otro. */
const workers = /^[a-z0-9-]+\.(ilovepdf|iloveimg|iloveapi)\.com$/

/**
 * Redimensionado con la API de iLoveIMG (https://www.iloveapi.com/docs): se abre una tarea, se sube el
 * archivo, se procesa y se baja. Cada ancho es una tarea, que consume créditos de la cuenta.
 */
export class ILoveImg {
  constructor(private readonly options: NonNullable<ImagesConfig['iloveimg']>) {}

  private async call(url: string, init: RequestInit): Promise<Response> {
    const response = await fetch(url, {
      ...init,
      headers: { 'X-Api-Key': this.options.key, ...(init.headers as Record<string, string>) },
      redirect: 'error',
    })
    if (!response.ok) throw new Error(`iLoveIMG ${response.status}`)
    return response
  }

  async resize(image: Buffer, type: string, width: number, height: number, signal: AbortSignal): Promise<Buffer> {
    const { url } = this.options
    const { server, task } = (await (await this.call(`${url}/v1/start/resizeimage`, { signal })).json()) as {
      server: string
      task: string
    }
    if (server !== new URL(url).host && !workers.test(server)) throw new Error('iLoveIMG: unexpected server')
    const base = `${new URL(url).protocol}//${server}/v1`

    const form = new FormData()
    form.append('task', task)
    form.append('file', new Blob([new Uint8Array(image)], { type }), 'image')
    const upload = await this.call(`${base}/upload`, { method: 'POST', body: form, signal })
    const { server_filename } = (await upload.json()) as { server_filename: string }

    await this.call(`${base}/process`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task,
        tool: 'resizeimage',
        files: [{ server_filename, filename: type === 'image/png' ? 'image.png' : 'image.jpg' }],
        resize_mode: 'pixels',
        pixels_width: width,
        pixels_height: height,
        maintain_ratio: true,
        no_enlarge_if_smaller: true,
      }),
    })
    return Buffer.from(
      await (await this.call(`${base}/download/${encodeURIComponent(task)}`, { signal })).arrayBuffer(),
    )
  }
}
