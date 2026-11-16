import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
  trailingSlash: true,
  poweredByHeader: false,
  output: 'standalone',
}

export default config
