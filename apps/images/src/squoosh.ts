import { Worker } from 'node:worker_threads'
import type { EncodeRequest } from './squoosh.worker.js'

/** Los ajustes avanzados de squoosh.app que más ahorran: esfuerzo máximo y color nítido en los bordes. */
const photo = { method: 6, use_sharp_yuv: 1 }
/** La primera es la de Squoosh por defecto. Las demás, solo si la imagen pesa más de lo permitido. */
const qualities = [75, 60, 45, 30, 15]
/** Sin pérdida, solo para logotipos e iconos: en una foto pesaría diez veces más. */
const lossless = { lossless: 1, quality: 100, method: 4, exact: 0 }
const maxLosslessBytes = 30 * 1024

export type Pixels = Pick<EncodeRequest, 'pixels' | 'width' | 'height'>

/** Comprime en WebP con Squoosh, en otro hilo. Una petición cada vez: quien llama espera su respuesta. */
export class Squoosh {
  private worker?: Worker

  /** Una imagen en WebP, con la mejor calidad que cabe en `maxBytes`. */
  async compress(image: Pixels, graphic: boolean, maxBytes: number): Promise<Buffer> {
    let webp!: Buffer
    for (const quality of qualities) {
      webp = await this.encode({ ...image, options: { ...photo, quality } })
      if (webp.length <= maxBytes) break
    }
    if (!graphic || webp.length > maxLosslessBytes) return webp
    const exact = await this.encode({ ...image, options: lossless })
    return exact.length <= maxLosslessBytes ? exact : webp
  }

  private encode(request: EncodeRequest): Promise<Buffer> {
    const worker = (this.worker ??= new Worker(new URL('./squoosh.worker.js', import.meta.url)))
    return new Promise((resolve, reject) => {
      const settle = (finish: () => void) => {
        worker.off('message', onMessage).off('error', onError)
        finish()
      }
      const onMessage = (reply: { webp?: Uint8Array; error?: string }) =>
        settle(() => (reply.webp ? resolve(Buffer.from(reply.webp)) : reject(new Error(reply.error))))
      // Un hilo caído no se reutiliza: la imagen siguiente abre otro.
      const onError = (error: unknown) => {
        this.worker = undefined
        settle(() => reject(error))
      }
      worker.on('message', onMessage).on('error', onError)
      worker.postMessage(request)
    })
  }

  async close(): Promise<void> {
    await this.worker?.terminate()
    this.worker = undefined
  }
}
