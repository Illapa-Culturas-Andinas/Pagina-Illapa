/**
 * Listados editoriales de Páginas, Categorías y Etiquetas (corrección funcional
 * 07-12-2026, TER-37/38/43). Lectura de la versión de trabajo de cada recurso
 * del sitio, con su estado editorial y su publicación vigente, en una sola
 * consulta por listado (sin N+1) y paginación real en servidor.
 *
 * Autorización: el llamador (editorial/workspace.ts) ya resolvió el sitio entre
 * los accesibles, aplicó el sitio activo y exigió la capacidad de lectura del
 * modelo en ese sitio; aquí cada consulta queda acotada a ese `site_id`. No se
 * usa overrideAccess: el alcance es el mismo que la regla `readSite` de Payload.
 *
 * HU-01 (RF-04): cada página lleva `publishedUrl`, la dirección de su versión
 * publicada en la web del sitio, y el listado el motivo por el que no la hay
 * para ninguna (`publishedUnavailable`). Una consulta más por listado, no por
 * página (editorial/publishedUrl.ts).
 */
import { frontendUnavailable, publishedPageUrl, readSiteFrontend } from './publishedUrl.ts'

type Query = <T>(text: string, values: unknown[]) => Promise<{ rows: T[] }>

export const pageListSize = 20
/** Hard ceiling of a taxonomy listing; the response says when it is reached. */
export const termListLimit = 2000

export const pageStates = ['draft', 'in-review', 'published'] as const
export type PageStateFilter = (typeof pageStates)[number]
export type PageListQuery = { q?: string | null; estado?: PageStateFilter | null; categoria?: string | null; modalidad?: 'libre' | 'plantilla' | null; pagina?: number }

export type PageListRow = {
  id: string
  title: string | null
  slug: string | null
  pathname: string | null
  state: string
  publishedPathname: string | null
  /** HU-01: URL completa de la versión publicada en la web del sitio; `null` si no se puede ver. */
  publishedUrl: string | null
  category: { id: string; title: string | null } | null
  template: { id: string; title: string | null } | null
  pageKind: string | null
  updatedAt: string
}

/** ILIKE pattern of a literal search text. */
export const likePattern = (text: string) => '%' + text.replace(/[\\%_]/g, match => '\\' + match) + '%'

export function listingSearch(params: URLSearchParams): string | null {
  const query = (params.get('q') ?? '').trim()
  return query && query.length <= 120 && !/[\u0000-\u001f\u007f]/.test(query) ? query : null
}

/** Normalizes the listing filters received from the URL (never trusted). */
export function pageListQuery(params: URLSearchParams): Required<PageListQuery> {
  const estado = params.get('estado')
  const categoria = params.get('categoria')
  const modalidad = params.get('modalidad')
  const pagina = Number(params.get('pagina'))
  return {
    q: listingSearch(params),
    estado: (pageStates as readonly string[]).includes(estado ?? '') ? estado as PageStateFilter : null,
    categoria: categoria && /^\d{1,10}$/.test(categoria) && Number(categoria) <= 2147483647 ? String(Number(categoria)) : null,
    modalidad: modalidad === 'libre' || modalidad === 'plantilla' ? modalidad : null,
    pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 99999 ? pagina : 1,
  }
}

/** Working-state filter: Borradores includes rejected versions returned to
 * their author; En revisión includes approved versions awaiting publication;
 * Publicadas are the pages with a published version, whatever their working
 * version (a published page with a later draft is listed there). */
const stateCondition: Record<PageStateFilter, string> = {
  draft: `w.state IN ('draft', 'rejected')`,
  'in-review': `w.state IN ('in-review', 'approved')`,
  published: 'w.published_pathname IS NOT NULL',
}

export async function listPages(query: Query, site: number, filters: Required<PageListQuery>) {
  const values: unknown[] = [site]
  const where: string[] = []
  if (filters.estado) where.push(stateCondition[filters.estado])
  if (filters.q) { values.push(likePattern(filters.q)); where.push(`(w.title ILIKE $${values.length} OR w.slug ILIKE $${values.length} OR w.pathname ILIKE $${values.length})`) }
  if (filters.categoria) { values.push(Number(filters.categoria)); where.push(`w.category_id = $${values.length}`) }
  if (filters.modalidad) where.push(filters.modalidad === 'libre' ? 'w.template_id IS NULL' : 'w.template_id IS NOT NULL')
  values.push(pageListSize, (filters.pagina - 1) * pageListSize)
  const [frontend, { rows }] = await Promise.all([readSiteFrontend(query, site), query<{ id: string | null; title: string | null; slug: string | null; pathname: string | null; state: string; published_pathname: string | null
    category_id: number | null; category_title: string | null; template_id: number | null; template_title: string | null; page_kind: string | null; updated_at: Date | string; total: string }>(`
    WITH w AS (
      SELECT r.document_id AS id, r.state, v.version_title AS title, v.version_slug AS slug, v.version_pathname AS pathname,
        v.version_primary_category_id AS category_id, v.version_template_id AS template_id, v.version_page_kind::text AS page_kind,
        v.updated_at, c.pathname AS published_pathname
      FROM editorial_resources r
      JOIN _pages_v v ON v.id::text = r.version_id AND v.parent_id::text = r.document_id AND v.version_site_id = r.site_id
      LEFT JOIN route_claims c ON c.site_id = r.site_id AND c.collection = 'pages' AND c.document_id = r.document_id AND c.state = 'published'
      WHERE r.site_id = $1 AND r.collection = 'pages'),
    filtered AS (SELECT w.* FROM w ${where.length ? 'WHERE ' + where.join(' AND ') : ''}),
    counted AS (SELECT count(*) AS total FROM filtered),
    windowed AS (
      SELECT * FROM filtered ORDER BY updated_at DESC, id DESC
      LIMIT $${values.length - 1} OFFSET $${values.length})
    SELECT w.*, cv.version_title AS category_title, t.title AS template_title, counted.total
    FROM counted LEFT JOIN windowed w ON true
    LEFT JOIN editorial_resources cr ON cr.collection = 'categories' AND cr.document_id = w.category_id::text AND cr.site_id = $1
    LEFT JOIN _categories_v cv ON cv.id::text = cr.version_id
    LEFT JOIN LATERAL (
      SELECT title FROM template_publications WHERE template_id = w.template_id ORDER BY version DESC LIMIT 1
    ) t ON true
    ORDER BY w.updated_at DESC, w.id DESC`, values)])
  const total = rows.length ? Number(rows[0].total) : 0
  return {
    rows: rows.filter(row => row.id !== null).map((row): PageListRow => ({
      id: String(row.id), title: row.title, slug: row.slug, pathname: row.pathname, state: row.state, publishedPathname: row.published_pathname,
      publishedUrl: publishedPageUrl(frontend, row.published_pathname),
      category: row.category_id == null ? null : { id: String(row.category_id), title: row.category_title },
      template: row.template_id == null ? null : { id: String(row.template_id), title: row.template_title },
      pageKind: row.page_kind, updatedAt: new Date(row.updated_at).toISOString(),
    })),
    total, page: filters.pagina, pageSize: pageListSize, totalPages: Math.max(1, Math.ceil(total / pageListSize)),
    publishedUnavailable: frontendUnavailable(frontend),
  }
}

export type TermListRow = {
  id: string
  title: string | null
  slug: string | null
  parent: string | null
  sortOrder: number | null
  description: string | null
  state: string
  published: boolean
  pages: number
  updatedAt: string
}

/** Whitelisted version tables; the collection never reaches SQL as text. */
const termTables = { categories: '_categories_v', tags: '_tags_v' } as const
export const isTermCollection = (value: string): value is keyof typeof termTables => Object.hasOwn(termTables, value)

/** Every term of the site (working versions), ordered for a stable tree. Pages
 * count the working versions whose primary category is the term (categories). */
export async function listTerms(query: Query, site: number, collection: keyof typeof termTables, search: string | null = null) {
  const pages = collection === 'categories' ? `LEFT JOIN (SELECT pv.version_primary_category_id AS id, count(*) AS pages
      FROM editorial_resources pr JOIN _pages_v pv ON pv.id::text = pr.version_id AND pv.parent_id::text = pr.document_id AND pv.version_site_id = pr.site_id
      WHERE pr.site_id = $1 AND pr.collection = 'pages' AND pv.version_primary_category_id IS NOT NULL GROUP BY 1) p ON p.id = v.parent_id` : ''
  const { rows } = await query<{ id: string; title: string | null; slug: string | null; parent: number | null; sort_order: number | string | null
    description: string | null; state: string; published: boolean; pages: string | null; updated_at: Date | string }>(`
    WITH RECURSIVE terms AS (
      SELECT r.document_id AS id, r.state, v.version_title AS title, v.version_slug AS slug, v.version_parent_id AS parent,
      v.version_sort_order AS sort_order, v.version_description AS description, v.updated_at,
      EXISTS (SELECT 1 FROM taxonomy_slug_claims s WHERE s.collection = $2 AND s.site_id = r.site_id AND s.document_id = r.document_id AND s.published) AS published,
      ${collection === 'categories' ? 'p.pages' : 'NULL'} AS pages
    FROM editorial_resources r
    JOIN ${termTables[collection]} v ON v.id::text = r.version_id AND v.parent_id::text = r.document_id AND v.version_site_id = r.site_id
    ${pages}
      WHERE r.site_id = $1 AND r.collection = $2
    ), matches AS (
      SELECT id, parent FROM terms WHERE title ILIKE $3 OR slug ILIKE $3
      UNION
      SELECT term.id, term.parent FROM terms term JOIN matches ON term.id = matches.parent::text
    )
    SELECT * FROM terms
    WHERE $3::text IS NULL OR id IN (SELECT id FROM matches)
    ORDER BY sort_order NULLS LAST, title, id
    LIMIT ${termListLimit + 1}`, [site, collection, search ? likePattern(search) : null])
  return {
    rows: rows.slice(0, termListLimit).map((row): TermListRow => ({
      id: String(row.id), title: row.title, slug: row.slug, parent: row.parent == null ? null : String(row.parent), sortOrder: row.sort_order == null ? null : Number(row.sort_order),
      description: row.description, state: row.state, published: row.published, pages: Number(row.pages ?? 0), updatedAt: new Date(row.updated_at).toISOString(),
    })),
    truncated: rows.length > termListLimit,
  }
}
