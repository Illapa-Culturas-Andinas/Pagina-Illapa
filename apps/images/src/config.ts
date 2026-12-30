import { withoutTrailingSlash } from '@platform/kernel/env'

export interface ImagesConfig {
  /** Carpeta de las imágenes: un volumen propio, que no comparte con ningún otro servicio. */
  directory: string
  /** Secreto con el que el CMS firma lo que ordena. */
  secret: string
  /** Redimensionado con iLoveIMG. Sin clave, se redimensiona aquí. */
  iloveimg?: { key: string; url: string }
  /** Sin él no se escribe registro (pruebas). */
  logLevel?: string
}

/** Tamaño máximo de un archivo subido. */
export const maxUploadBytes = 25 * 1024 * 1024

/** Anchos que se publican; una imagen más pequeña se queda en el suyo, nunca se amplía. */
export const widths = [480, 720, 1200, 1920]

/** Peso máximo de cada versión. Una foto normal no llega; una con mucho detalle baja de calidad hasta caber. */
export const maxImageBytes = 300 * 1024

export function readConfig(env = process.env): ImagesConfig {
  const secret = env.PLATFORM_TOKEN_SECRET ?? ''
  if (secret.length < 32) throw new Error('PLATFORM_TOKEN_SECRET missing or too short')
  const key = env.ILOVEIMG_SECRET_KEY?.trim()
  // La dirección solo se cambia en las pruebas, contra un servicio simulado.
  const url = withoutTrailingSlash(env.ILOVEIMG_URL || 'https://api.ilovepdf.com')
  return {
    directory: env.IMAGES_DIR || './storage',
    secret,
    iloveimg: key ? { key, url } : undefined,
    logLevel: env.LOG_LEVEL || 'info',
  }
}
