import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  // Bootstrap is explicitly not indexable; enable indexing only after SEO release review.
  return { rules: { userAgent: '*', disallow: '/' } }
}
