/** HU-01 (RF-04) · Dirección de la página publicada de un sitio.
 *
 * El servidor compone la URL completa (web registrada del sitio + ruta base +
 * ruta publicada) con la regla del contrato, la misma que usa el frontend para
 * enlazar; el cliente no replica reglas. No se consulta la web: la URL y la
 * ruta base se guardaron al comprobarla desde la ficha del sitio (HU-00).
 *
 * Autorización: quien llama (editorial/workspace.ts) ya resolvió el sitio entre
 * los accesibles y exigió la capacidad de lectura; la consulta queda acotada a
 * ese sitio. De los demás sitios solo se lee la ruta base de los que comparten
 * la misma web, para no dar por buena una ruta que sirve otro sitio.
 *
 * Límite conocido: esa protección solo conoce los sitios hermanos que ya tienen
 * su web registrada en el CMS. Mientras un hermano que la web sirve (p. ej. ES en
 * `/es/`) siga sin URL en el CMS, una página del sitio raíz publicada bajo ese
 * prefijo (`/es/x/`) recibe una URL que la web sirve como el otro sitio: «Ver»
 * muestra una página pública equivocada o un 404 de la misma web ya comprobada,
 * nunca otro origen. Se corrige solo al registrar la web del hermano. No se
 * guardan las rutas base de toda la identidad: sería otra columna auditada que
 * también quedaría desfasada cuando la web añade un sitio (SCOPE-HU-01.md).
 */
import { frontendPagePath } from '../../../../packages/contracts/frontend-identity-v1.ts'

type Query = <T>(text: string, values: unknown[]) => Promise<{ rows: T[] }>

export type SiteFrontend = {
  /** Origen de la web del sitio (`sites.frontend_url`). */
  url: string | null
  /** Ruta bajo la que esa web sirve el sitio (`sites.frontend_base_path`). */
  basePath: string | null
  /** Rutas base de los demás sitios registrados en esa misma web. */
  otherBasePaths: string[]
}

/** Por qué no se puede ver ninguna página publicada del sitio; `null` si se puede. */
export type FrontendUnavailable = 'sin-url' | 'sin-ruta-base'
export const frontendUnavailable = (frontend: SiteFrontend): FrontendUnavailable | null =>
  !frontend.url ? 'sin-url' : !frontend.basePath ? 'sin-ruta-base' : null

export async function readSiteFrontend(query: Query, site: number): Promise<SiteFrontend> {
  const { rows: [row] } = await query<{ frontend_url: string | null; frontend_base_path: string | null; others: string[] | null }>(`
    SELECT s.frontend_url, s.frontend_base_path,
      (SELECT array_agg(o.frontend_base_path ORDER BY o.id) FROM sites o
        WHERE o.frontend_url = s.frontend_url AND o.id <> s.id AND o.frontend_base_path IS NOT NULL) AS others
    FROM sites s WHERE s.id = $1`, [site])
  return { url: row?.frontend_url ?? null, basePath: row?.frontend_base_path ?? null, otherBasePaths: row?.others ?? [] }
}

/** URL de la página publicada en `publishedPathname`; `null` si el sitio no tiene
 * web comprobada, la página no está publicada o la web no sirve esa ruta. */
export function publishedPageUrl(frontend: SiteFrontend, publishedPathname: string | null): string | null {
  if (!frontend.url || !frontend.basePath || !publishedPathname) return null
  const path = frontendPagePath(frontend.basePath, publishedPathname, frontend.otherBasePaths)
  return path === null ? null : frontend.url + path
}
