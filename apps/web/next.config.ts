import type { NextConfig } from 'next'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dirname = path.dirname(fileURLToPath(import.meta.url))

/**
 * Carpeta del dominio en la que se publica este mercado (`/es`); vacía, ocupa el dominio entero.
 * Next la fija al construir: un mercado con carpeta tiene su propia imagen.
 */
const basePath = (process.env.WEB_BASE_PATH ?? '').replace(/\/+$/, '')
if (basePath && !/^(\/[a-z0-9-]+)+$/.test(basePath)) throw new Error(`WEB_BASE_PATH no válida: ${basePath}`)

const config: NextConfig = {
  ...(basePath ? { basePath } : {}),
  // También la leen los componentes de cliente, para escribir sus enlaces.
  env: { WEB_BASE_PATH: basePath },
  reactStrictMode: true,
  trailingSlash: true,
  poweredByHeader: false,
  output: 'standalone',
  turbopack: { root: path.resolve(dirname, '../..') },
}

export default config
