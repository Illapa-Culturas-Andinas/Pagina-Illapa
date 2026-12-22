import type { MetadataRoute } from 'next'

// Se genera en cada petición: la imagen se construye una vez, sin saber el mercado ni si se indexa.
export const dynamic = 'force-dynamic'

/**
 * Rastreadores de los asistentes de IA. Para que una respuesta generada pueda citar el sitio,
 * su rastreador tiene que poder leerlo: se les permite de forma explícita. Con
 * `ALLOW_AI_CRAWLERS=false` se les cierra el paso (el sitio deja de poder ser citado).
 */
const aiCrawlers = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
]

export default function robots(): MetadataRoute.Robots {
  // Hasta aprobar dominios e indexación, nada se rastrea.
  if (process.env.SITE_INDEXABLE !== 'true') return { rules: { userAgent: '*', disallow: '/' } }
  const open = { allow: '/', disallow: ['/preview/', '/api/'] }
  const ai = process.env.ALLOW_AI_CRAWLERS === 'false' ? { disallow: '/' } : open
  return {
    rules: [
      { userAgent: '*', ...open },
      { userAgent: aiCrawlers, ...ai },
    ],
    sitemap: `${(process.env.SITE_PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '')}/sitemap.xml`,
  }
}
