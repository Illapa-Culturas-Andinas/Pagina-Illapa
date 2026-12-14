import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return process.env.SITE_INDEXABLE === 'true'
    ? {
        rules: { userAgent: '*', allow: '/', disallow: '/preview/' },
        sitemap: `${(process.env.SITE_PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '')}/sitemap.xml`,
      }
    : { rules: { userAgent: '*', disallow: '/' } }
}
