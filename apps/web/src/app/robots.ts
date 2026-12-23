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

/**
 * Mercados publicados en una carpeta de este mismo dominio (`https://acme.example/es`), de entre todas
 * las webs (WEB_URLS). Los buscadores solo leen el robots.txt de la raíz: el suyo no lo ve nadie.
 */
const foldersHere = (own: URL) =>
  (process.env.WEB_URLS ?? '').split(',').flatMap(value => {
    const url = URL.canParse(value.trim()) ? new URL(value.trim()) : null
    const folder = url?.pathname.replace(/\/+$/, '')
    return url && folder && url.origin === own.origin && own.pathname === '/' ? [folder] : []
  })

export default function robots(): MetadataRoute.Robots {
  const site = (process.env.SITE_PUBLIC_URL || 'http://localhost:3000').replace(/\/+$/, '')
  const own = new URL(site)
  const folders = foldersHere(own)
  const sitemaps = folders.map(folder => `${own.origin}${folder}/sitemap.xml`)
  // Hasta aprobar dominios e indexación, nada se rastrea. Los mercados en carpetas se dejan pasar: cada
  // uno abre o cierra la indexación en sus propias páginas, y para leerlo hay que poder rastrearlas.
  if (process.env.SITE_INDEXABLE !== 'true')
    return {
      rules: {
        userAgent: '*',
        ...(folders.length ? { allow: folders.map(folder => `${folder}/`) } : {}),
        disallow: '/',
      },
      ...(sitemaps.length ? { sitemap: sitemaps } : {}),
    }
  const open = { allow: '/', disallow: ['', ...folders].flatMap(folder => [`${folder}/preview/`, `${folder}/api/`]) }
  const ai = process.env.ALLOW_AI_CRAWLERS === 'false' ? { disallow: '/' } : open
  return {
    rules: [
      { userAgent: '*', ...open },
      { userAgent: aiCrawlers, ...ai },
    ],
    sitemap: sitemaps.length ? [`${site}/sitemap.xml`, ...sitemaps] : `${site}/sitemap.xml`,
  }
}
