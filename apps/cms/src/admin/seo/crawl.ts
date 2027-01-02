/** Lo que se mira en un informe de Screaming Frog, de lo más grave a lo menos. */
export const crawlChecks = [
  'broken',
  'failed',
  'noindex',
  'noTitle',
  'sameTitle',
  'noHeading',
  'noDescription',
  'sameDescription',
  'redirected',
  'thin',
  'deep',
  'heavyImage',
] as const
export type CrawlCheck = (typeof crawlChecks)[number]
/** Cuántas direcciones cumplen cada aviso y una muestra de ellas. */
export type CrawlIssues = Partial<Record<CrawlCheck, { count: number; urls: string[] }>>
export type Crawl = { pages: number; issues: CrawlIssues }

/** Direcciones que se guardan de cada aviso. */
export const maxUrls = 50
const minWords = 200
const maxDepth = 3
const maxImageBytes = 500 * 1024

/** Filas de un CSV, con comillas, comas y saltos de línea dentro de las celdas. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < source.length; index++) {
    const char = source[index]
    if (quoted) {
      if (char !== '"') cell += char
      else if (source[index + 1] === '"') {
        cell += '"'
        index++
      } else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(cell)
      cell = ''
    } else if (char === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')])
      row = []
      cell = ''
    } else cell += char
  }
  if (cell || row.length) rows.push([...row, cell])
  return rows
}

/**
 * Resume la exportación «Internal: All» de Screaming Frog (en inglés). `null` si el archivo no es eso.
 * Se hace en el navegador: el archivo entero nunca sale del equipo de quien lo carga.
 */
export function readCrawl(text: string): Crawl | null {
  const [header, ...rows] = csvRows(text)
  const at = new Map((header ?? []).map((name, index) => [name.trim().toLowerCase(), index]))
  if (!at.has('address') || !at.has('status code')) return null
  const found = new Map<CrawlCheck, string[]>()
  const add = <Key>(lists: Map<Key, string[]>, key: Key, url: string) => {
    const list = lists.get(key)
    if (list) list.push(url)
    else lists.set(key, [url])
  }
  const note = (check: CrawlCheck, url: string) => add(found, check, url)
  const repeated = { sameTitle: new Map<string, string[]>(), sameDescription: new Map<string, string[]>() }
  let pages = 0

  for (const row of rows) {
    const cell = (name: string) => row[at.get(name) ?? -1]?.trim() ?? ''
    const url = cell('address')
    if (!/^https?:\/\//i.test(url)) continue
    const status = Number(cell('status code'))
    const type = cell('content type').toLowerCase()
    if (status >= 400 && status < 500) note('broken', url)
    else if (status >= 500 || status === 0) {
      // Sin respuesta porque robots.txt no deja entrar no es un fallo.
      if (!/robots/i.test(cell('status'))) note('failed', url)
    } else if (status >= 300) note('redirected', url)
    if (type.startsWith('image/') && Number(cell('size (bytes)') || cell('size')) > maxImageBytes)
      note('heavyImage', url)
    if (status !== 200 || !type.includes('html')) continue
    pages++
    if (/noindex/i.test(cell('indexability status'))) {
      note('noindex', url)
      continue // lo que Google no ve no necesita título ni descripción
    }
    if (/^non-indexable$/i.test(cell('indexability'))) continue // su versión principal es otra
    for (const [column, missing, same] of [
      ['title 1', 'noTitle', 'sameTitle'],
      ['meta description 1', 'noDescription', 'sameDescription'],
    ] as const) {
      if (!at.has(column)) continue
      const value = cell(column)
      if (!value) note(missing, url)
      else add(repeated[same], value, url)
    }
    if (at.has('h1-1') && !cell('h1-1')) note('noHeading', url)
    if (cell('word count') && Number(cell('word count')) < minWords) note('thin', url)
    if (Number(cell('crawl depth')) > maxDepth) note('deep', url)
  }
  for (const check of ['sameTitle', 'sameDescription'] as const)
    for (const urls of repeated[check].values()) if (urls.length > 1) for (const url of urls) note(check, url)

  const issues: CrawlIssues = {}
  for (const check of crawlChecks) {
    const urls = found.get(check)
    if (urls) issues[check] = { count: urls.length, urls: urls.slice(0, maxUrls) }
  }
  return pages ? { pages, issues } : null
}

/** Dominio del informe: el de su primera dirección, que es por donde empezó la revisión. */
export function crawlHost(text: string): string {
  const [header, first] = csvRows(text.slice(0, 50_000))
  const address = first?.[(header ?? []).findIndex(name => name.trim().toLowerCase() === 'address')] ?? ''
  return URL.canParse(address) ? new URL(address).hostname.replace(/^www\./, '') : ''
}

/** Si `value` tiene la forma que produce `readCrawl`: es lo único que se guarda. */
export function isCrawlIssues(value: unknown): value is CrawlIssues {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value).every(([check, issue]: [string, { count?: unknown; urls?: unknown } | null]) => {
    if (!crawlChecks.includes(check as CrawlCheck) || !issue) return false
    const { count, urls } = issue
    return (
      Number.isSafeInteger(count) &&
      Number(count) > 0 &&
      Array.isArray(urls) &&
      urls.length <= maxUrls &&
      urls.every(url => typeof url === 'string' && url.length <= 2000 && /^https?:\/\//i.test(url))
    )
  })
}
