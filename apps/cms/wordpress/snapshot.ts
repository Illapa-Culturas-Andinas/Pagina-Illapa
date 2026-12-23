import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parse, type DefaultTreeAdapterTypes } from 'parse5'
import { parseRedirects } from '../src/collections/redirects/import.ts'
import { textOf } from './convert.ts'
import type { Entry, Section, Snapshot } from './types.ts'

/**
 * Copia el contenido público de WordPress en una carpeta: `snapshot.json` (textos, fechas, idiomas y
 * datos SEO) y `html/` (cada página tal como se veía). Solo lee; no necesita credenciales.
 *
 *   pnpm --filter @platform/cms wordpress:snapshot https://sitio-anterior.example ./copia [redirecciones.csv]
 */
const [origin, folder, redirectsFile] = process.argv.slice(2).filter(value => value !== '--')
if (!origin || !folder)
  throw new Error('Uso: wordpress:snapshot <dirección de WordPress> <carpeta> [redirecciones.csv]')

const locales = ['en', 'es', 'pt'] as const
/** Tipos de WordPress que no son contenido público propio. */
const internal = /^(attachment|nav_menu_item|wp_|oxy|ct_template|elementor|e-|rm_|fluent|whatsapp)/

async function get(url: string, attempts = 4): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(45_000) })
      if (response.status < 500 || attempt === attempts) return response
    } catch (error) {
      // Una dirección en bucle no mejora repitiendo la petición.
      if (attempt === attempts || /redirect/i.test(String((error as Error).cause ?? error))) throw error
    }
    await new Promise(resolve => setTimeout(resolve, attempt * 1000))
  }
}

async function pool<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let next = 0
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const index = next++
        out[index] = await work(items[index])
      }
    }),
  )
  return out
}

type Post = {
  id: number
  link: string
  type: string
  date_gmt: string
  title: { rendered: string }
  content?: { rendered: string }
  translations?: Entry['translations']
  _embedded?: { 'wp:featuredmedia'?: { source_url?: string; alt_text?: string }[] }
}
type Element = DefaultTreeAdapterTypes.Element
const all = (node: DefaultTreeAdapterTypes.Node, tag: string): Element[] =>
  ('childNodes' in node ? node.childNodes : []).flatMap(child => [
    ...('tagName' in child && child.tagName === tag ? [child] : []),
    ...all(child, tag),
  ])
const plain = (html: string) =>
  all(parse(`<p>${html}</p>`), 'p')
    .map(textOf)
    .join('')
    .replace(/\s+/g, ' ')
    .trim()

/** Título, descripción y permiso de indexación que la página declara en su cabecera. */
function headOf(html: string): NonNullable<Entry['seo']> {
  const head = all(parse(html), 'head')[0]
  const meta = (name: string) => {
    const tag = all(head, 'meta').find(item =>
      item.attrs.some(({ name: key, value }) => key === 'name' && value === name),
    )
    return tag?.attrs.find(item => item.name === 'content')?.value.trim() || undefined
  }
  const title = all(head, 'title')[0]
  return {
    title: title ? textOf(title).replace(/\s+/g, ' ').trim() : '',
    description: meta('description'),
    noindex: /noindex/i.test(meta('robots') ?? ''),
  }
}

/** Descarga una página si responde en su propia dirección; si redirige o falla, nada. */
async function pageHtml(url: string): Promise<string | null> {
  try {
    const response = await get(url)
    if (!response.ok || new URL(response.url).pathname !== new URL(url).pathname) return null
    return await response.text()
  } catch {
    return null
  }
}

const api = `${origin.replace(/\/+$/, '')}/wp-json/wp/v2`
const types = (await (await get(`${api}/types`)).json()) as Record<string, { slug: string; rest_base: string }>
const bases = Object.values(types).flatMap(type => (internal.test(type.slug) ? [] : [type.rest_base]))

const entries: Entry[] = []
await pool(
  bases.flatMap(base => locales.map(locale => ({ base, locale }))),
  4,
  async ({ base, locale }) => {
    for (let page = 1, pages = 1; page <= pages; page++) {
      const response = await get(
        `${api}/${base}?per_page=50&page=${page}&lang=${locale}&orderby=id&order=asc&_embed=wp:featuredmedia`,
      )
      if (!response.ok) return void console.warn(`Tipo omitido: ${base} (${locale}) respondió ${response.status}`)
      pages = Number(response.headers.get('x-wp-totalpages')) || 1
      for (const post of (await response.json()) as Post[]) {
        const image = post._embedded?.['wp:featuredmedia']?.[0]
        entries.push({
          id: post.id,
          type: post.type,
          locale,
          url: post.link,
          title: plain(post.title.rendered),
          html: post.content?.rendered ?? '',
          publishedAt: `${post.date_gmt}Z`,
          translations: post.translations ?? {},
          ...(image?.source_url ? { image: { url: image.source_url, alt: image.alt_text ?? '' } } : {}),
        })
      }
    }
  },
)
entries.sort((a, b) => a.id - b.id)

await mkdir(path.join(folder, 'html'), { recursive: true })
await pool(entries, 6, async entry => {
  const html = await pageHtml(entry.url)
  if (!html) return
  entry.seo = headOf(html)
  await writeFile(path.join(folder, 'html', `${entry.id}.html`), html)
})

// Tramos de dirección que no son una publicación: los listados del sitio (blog, atractivos…).
const published = new Set(entries.map(entry => entry.url))
const parents = new Set<string>()
for (const { url } of entries) {
  const segments = new URL(url).pathname.split('/').filter(Boolean).slice(0, -1)
  for (; segments.length; segments.pop()) parents.add(new URL(`/${segments.join('/')}/`, origin).toString())
}
const sections: Section[] = []
await pool(
  [...parents].filter(url => !published.has(url)),
  6,
  async url => {
    const html = await pageHtml(url)
    if (!html) return
    const { title, description } = headOf(html)
    const heading = all(parse(html), 'h1')
      .map(node => textOf(node).replace(/\s+/g, ' ').trim())
      .find(Boolean)
    // Sin descripción propia, Rank Math repite el título.
    sections.push({ url, heading, description: description === title ? undefined : description })
  },
)

const redirects = redirectsFile
  ? parseRedirects(await readFile(redirectsFile, 'utf8')).rows.map(({ from, to }) => ({ from, to }))
  : []
const snapshot: Snapshot = { origin, takenAt: new Date().toISOString(), entries, sections, redirects }
await writeFile(path.join(folder, 'snapshot.json'), JSON.stringify(snapshot))
const closed = entries.filter(entry => !entry.seo)
console.log(
  `${entries.length} publicaciones, ${sections.length} listados y ${redirects.length} redirecciones en ${folder}`,
)
if (closed.length)
  console.log(`No abrían en su dirección (${closed.length}):\n${closed.map(entry => `  ${entry.url}`).join('\n')}`)
