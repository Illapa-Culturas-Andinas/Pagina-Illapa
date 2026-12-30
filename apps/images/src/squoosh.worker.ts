import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { parentPort } from 'node:worker_threads'
import encode, { init } from '@jsquash/webp/encode.js'

/**
 * El codificador WebP de Squoosh (paquete @jsquash/webp, que mantiene los códecs de squoosh.app). En su
 * propio hilo: comprimir ocupa el procesador y, mientras tanto, las imágenes se siguen sirviendo.
 */
const folder = path.dirname(createRequire(import.meta.url).resolve('@jsquash/webp/encode.js'))
const ready = readFile(path.join(folder, 'codec/enc/webp_enc_simd.wasm')).then(async bytes =>
  init(await WebAssembly.compile(new Uint8Array(bytes))),
)

export type EncodeRequest = { pixels: Uint8Array; width: number; height: number; quality: number }

parentPort!.on('message', async ({ pixels, width, height, quality }: EncodeRequest) => {
  try {
    await ready
    const image = { data: new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength), width, height }
    parentPort!.postMessage({ webp: new Uint8Array(await encode(image as ImageData, { quality })) })
  } catch (error) {
    parentPort!.postMessage({ error: error instanceof Error ? error.message : 'encoding failed' })
  }
})
