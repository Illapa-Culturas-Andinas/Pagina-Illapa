import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'
import { normalizePathname } from '../routing/pathname.ts'

export type PublicHome = {
  site: { siteId: string; locale: 'en' | 'es' | 'pt' } | null
  home: { title: string; summary: string; seo: { title: string; description: string } } | null
  languages: { siteId: string; locale: 'en' | 'es' | 'pt'; path: string }[]
}

type HomeRow = PublicHome['languages'][number] & { home: PublicHome['home'] }

export async function readPublishedHome(payload: Payload, siteId: string, pathname: string): Promise<PublicHome> {
  // Pages and route claims are promoted in the same editorial transaction.
  // A single read sees the same committed state for the home and its languages.
  const { rows } = await payload.db.drizzle.execute<HomeRow>(sql`
    SELECT s.site_id AS "siteId", market.locale, market.path,
      CASE WHEN p.id IS NOT NULL THEN json_build_object(
        'title', p.title, 'summary', p.summary,
        'seo', json_build_object('title', p.seo_title, 'description', p.seo_description)
      ) END AS home
    FROM (VALUES ('illapa-en', 'en', '/', 1), ('illapa-es', 'es', '/es/', 2), ('illapa-pt', 'pt', '/pt/', 3))
      AS market(site_id, locale, path, position)
    JOIN sites s ON s.site_id = market.site_id AND s.primary_locale::text = market.locale AND s.status = 'active'
    LEFT JOIN route_claims c ON c.site_id = s.id AND c.pathname = '/' AND c.collection = 'pages' AND c.state = 'published'
    LEFT JOIN pages p ON p.site_id = s.id AND p.id::text = c.document_id
      AND p.pathname = c.pathname AND p.page_kind = 'home' AND p._status = 'published'
      AND p.title IS NOT NULL AND p.summary IS NOT NULL AND p.seo_title IS NOT NULL AND p.seo_description IS NOT NULL
    ORDER BY market.position
  `)
  const current = rows.find(row => row.siteId === siteId)
  return {
    site: current ? { siteId: current.siteId, locale: current.locale } : null,
    // Each site owns an editorial root independently of the web's language prefix.
    home: pathname === '/' ? current?.home ?? null : null,
    languages: rows.filter(row => row.home !== null).map(({ siteId, locale, path }) => ({ siteId, locale, path })),
  }
}

export async function publicHome(req: PayloadRequest): Promise<Response> {
  const siteIds = req.searchParams.getAll('siteId')
  const pathnames = req.searchParams.getAll('pathname')
  const [siteId] = siteIds
  const invalid = () => Response.json({ error: 'Invalid siteId or pathname' }, { status: 400 })

  if (siteIds.length !== 1 || siteId.length > 64 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(siteId) ||
    pathnames.length !== 1) return invalid()

  let pathname: string
  try {
    pathname = normalizePathname(pathnames[0])
  } catch {
    return invalid()
  }

  try {
    const result = await readPublishedHome(req.payload, siteId, pathname)
    return Response.json(result, { headers: { date: new Date().toUTCString() } })
  } catch {
    req.payload.logger.error('Public home query failed')
    return Response.json({ error: 'Public home unavailable' }, { status: 503 })
  }
}
