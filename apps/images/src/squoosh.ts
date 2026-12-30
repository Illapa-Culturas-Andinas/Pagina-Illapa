import { Worker } from 'node:worker_threads'
import type { EncodeRequest } from './squoosh.worker.js'

/** Comprime en WebP con Squoosh, en otro hilo. Una petición cada vez: quien llama espera su respuesta. */
export class Squoosh {
  private worker?: Worker

  encode(request: EncodeRequest): Promise<Buffer> {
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
