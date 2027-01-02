import { cropTo, focusOf, frameNames, imageFrames, type ImageFocus, type ImageVariant } from '@platform/kernel/images'
import sharp from 'sharp'
import { maxImageBytes, widths, type ImagesConfig } from './config.js'
import { ILoveImg } from './iloveimg.js'
import { Squoosh } from './squoosh.js'

/** Lo que admite la biblioteca del CMS (`heif` es como se reconoce AVIF). Sin SVG: puede contener guiones. */
const formats = ['jpeg', 'png', 'webp', 'heif']
/** Una foto de 50 MP pasa; una imagen hecha para agotar la memoria, no. */
const maxPixels = 60_000_000

/** Lo que se espera a iLoveIMG por imagen, entre todos sus anchos: el CMS espera 50 segundos en total. */
const remotePatienceMs = 25_000

/** El archivo no es una imagen admitida: es culpa de quien lo envía, no del servicio. */
export class UnsupportedImage extends Error {}

export type Processed = { variants: (ImageVariant & { data: Buffer })[]; resizer: 'iloveimg' | 'local' }

/**
 * De un archivo subido a sus versiones publicadas: endereza, pasa a sRGB y quita los metadatos de la
 * cámara (también la ubicación), redimensiona, prepara un recorte por cada forma que usan las plantillas y
 * comprime en WebP con Squoosh.
 */
export class Pipeline {
  private readonly squoosh = new Squoosh()
  private readonly iloveimg?: ILoveImg
  /** Las imágenes se procesan de una en una: varias a la vez agotarían la memoria del contenedor. */
  private last: Promise<unknown> = Promise.resolve()

  constructor(
    config: Pick<ImagesConfig, 'iloveimg'>,
    private readonly warn: (error: unknown) => void = () => {},
  ) {
    this.iloveimg = config.iloveimg && new ILoveImg(config.iloveimg)
  }

  process(original: Buffer, focus = focusOf(50, 50)): Promise<Processed> {
    const result = this.last.then(() => this.run(original, focus))
    this.last = result.catch(() => {})
    return result
  }

  private async run(original: Buffer, focus: ImageFocus): Promise<Processed> {
    const { master, type, width, height, ready, opaque } = await this.open(original)
    const largest = Math.min(width, widths[widths.length - 1])
    const targets = [...widths.filter(value => value < largest), largest]
    let remote = this.iloveimg
    const patience = AbortSignal.timeout(remotePatienceMs)
    const variants: Processed['variants'] = []
    for (const target of targets) {
      const wanted = Math.max(1, Math.round((height * target) / width))
      let resized: Buffer | undefined
      if (remote && target < width) {
        try {
          resized = await this.checked(await remote.resize(master, type, target, wanted, patience), target)
        } catch (error) {
          // Sin créditos o sin respuesta, la imagen se publica igual: el resto se redimensiona aquí.
          this.warn(error)
          remote = undefined
        }
      }
      const { data: pixels, info } = await sharp(resized ?? master, { limitInputPixels: maxPixels })
        .resize({ width: target, ...(resized ? {} : { height: wanted, fit: 'fill' as const }) })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const image = { pixels, width: info.width, height: info.height }
      const webp = await this.squoosh.compress(image, type === 'image/png', maxImageBytes)
      // Quien ya la trae optimizada no pierde calidad: volver a comprimirla solo la empeoraría.
      const data = ready && target === width && original.length <= webp.length ? original : webp
      variants.push({ frame: null, width: info.width, height: info.height, bytes: data.length, data })
    }
    // Un logotipo o un icono transparente se muestra entero: recortarlo lo rompería.
    if (opaque) variants.push(...(await this.cuts(master, width, height, focus)))
    return { variants, resizer: remote ? 'iloveimg' : 'local' }
  }

  /**
   * Un recorte por cada forma de las plantillas, sin deformar ni ampliar. La que ya tiene la foto no se repite:
   * sirve la foto entera. Se hacen siempre aquí: a iLoveIMG le costaría once pedidos más por imagen.
   */
  private async cuts(master: Buffer, width: number, height: number, focus: ImageFocus) {
    const cuts: Processed['variants'] = []
    for (const frame of frameNames) {
      const { ratio, widths: wanted } = imageFrames[frame]
      if (Math.abs(width / height / ratio - 1) < 0.02) continue
      const area = cropTo(width, height, ratio, focus)
      const largest = Math.min(area.width, wanted[wanted.length - 1])
      // Los anchos menores salen del mayor, ya recortado: abrir la foto original cada vez costaría más.
      const base = await sharp(master, { limitInputPixels: maxPixels })
        .extract(area)
        .resize({ width: largest, height: Math.max(1, Math.round(largest / ratio)), fit: 'fill' })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true })
      const raw = { width: base.info.width, height: base.info.height, channels: 4 as const }
      for (const target of [...wanted.filter(value => value < largest), largest]) {
        const { data: pixels, info } =
          target === largest
            ? base
            : await sharp(base.data, { raw })
                .resize({ width: target, height: Math.max(1, Math.round(target / ratio)), fit: 'fill' })
                .raw()
                .toBuffer({ resolveWithObject: true })
        const size = { width: info.width, height: info.height }
        const data = await this.squoosh.compress({ pixels, ...size }, false, maxImageBytes)
        cuts.push({ frame, ...size, bytes: data.length, data })
      }
    }
    return cuts
  }

  /** La imagen enderezada y sin metadatos, en un formato que admite cualquier servicio. */
  private async open(original: Buffer) {
    try {
      const { format, hasAlpha, exif, xmp, iptc, icc, orientation, pages } = await sharp(original, {
        limitInputPixels: maxPixels,
      }).metadata()
      if (!formats.includes(format)) throw new Error('format')
      const upright = sharp(original, { limitInputPixels: maxPixels }).rotate().toColorspace('srgb')
      const { data, info } = await (
        hasAlpha ? upright.png({ compressionLevel: 3 }) : upright.jpeg({ quality: 95, chromaSubsampling: '4:4:4' })
      ).toBuffer({ resolveWithObject: true })
      // Un WebP sin metadatos ni giro ya está como se publica.
      const ready = format === 'webp' && !(exif || xmp || iptc || icc || orientation || pages)
      const type = hasAlpha ? 'image/png' : 'image/jpeg'
      const opaque = !hasAlpha || (await sharp(data, { limitInputPixels: maxPixels }).stats()).isOpaque
      return { master: data, type, width: info.width, height: info.height, ready, opaque }
    } catch {
      throw new UnsupportedImage('unsupported image')
    }
  }

  /** Lo que devuelve un tercero solo se usa si es la imagen con el ancho pedido. */
  private async checked(image: Buffer, width: number): Promise<Buffer> {
    if ((await sharp(image, { limitInputPixels: maxPixels }).metadata()).width !== width)
      throw new Error('iLoveIMG: unexpected size')
    return image
  }

  close(): Promise<void> {
    return this.squoosh.close()
  }
}
