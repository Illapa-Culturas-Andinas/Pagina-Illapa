import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayload, type Payload, type RequiredDataFromCollectionSlug, type Where } from 'payload'
import type { SiteLocale } from '@platform/contracts/content'
import { slotsOf, type Slot } from '../src/collections/pages/composition.ts'
import config from '../src/payload.config.ts'
import { templates as seedTemplates } from '../seed/content/templates.ts'
import { missingSites } from './sites.ts'
import { correct, type Corrections } from './corrections.ts'
import { linker, planImport, type PlannedPage, type TemplateKey } from './plan.ts'
import { linkTranslation } from '../src/collections/pages/copy.ts'
import { relink, resolver, translationKeys } from './relink.ts'
import { placeIn, withRoomFor, type Placeable } from './slots.ts'
import type { Block, Snapshot, SourceImage } from './types.ts'

/**
 * Crea en el CMS las páginas de una copia de WordPress (`snapshot.ts`), cada una con su misma ruta.
 * Se puede repetir: lo que ya existe no se toca, así que nunca pisa lo que un editor haya cambiado.
 *
 *   WORDPRESS_SNAPSHOT=./copia pnpm --filter @platform/cms wordpress:import
 *
 * WORDPRESS_LOCALES=es,pt limita la carga a esos idiomas; los demás no se tocan. WORDPRESS_SITES crea antes el
 * sitio que falte (illapa-es=https://es.ejemplo.com illapa-pt=https://pt.ejemplo.com), con los datos de la
 * empresa del que ya hay. WORDPRESS_DRY_RUN=true solo escribe el informe. WORDPRESS_ONLY=/blog/ limita la carga a las rutas
 * que empiezan así. WORDPRESS_NAVIGATION=true sustituye el menú y el pie de cada sitio por los de WordPress.
 * WORDPRESS_LINK=en no crea nada: une las páginas que ese mercado ya tenía con las traídas (`relink.ts`).
 * `correcciones.json`, si está en la carpeta, arregla lo que falta en WordPress (`corrections.ts`).
 * El informe queda en la carpeta de la copia (`informe.json`).
 */
const folder = process.env.WORDPRESS_SNAPSHOT
if (!folder) throw new Error('Defina WORDPRESS_SNAPSHOT con la carpeta de la copia.')
const dryRun = process.env.WORDPRESS_DRY_RUN === 'true'
const only = process.env.WORDPRESS_ONLY
/** Mercados que ya tenían sus páginas: solo se enlazan con las traídas y se corrigen sus enlaces; no se crea nada. */
const linked = (['en', 'es', 'pt'] as const).filter(locale => process.env.WORDPRESS_LINK?.split(',').includes(locale))
const withNavigation = process.env.WORDPRESS_NAVIGATION === 'true'
const locales = (['en', 'es', 'pt'] as const).filter(
  locale =>
    !linked.length && (!process.env.WORDPRESS_LOCALES || process.env.WORDPRESS_LOCALES.split(',').includes(locale)),
)
if (!locales.length && !linked.length) throw new Error('WORDPRESS_LOCALES no nombra ningún idioma (en, es, pt).')
const system = { overrideAccess: true, context: { skipActivity: true } } as const
/** Plantillas del contenido traído. A las que ya existan en el CMS solo se les añaden los componentes que falten. */
const templates: Record<
  TemplateKey,
  { key: string; name: string; description: string; slots?: { component: string }[] }
> = {
  article: {
    key: 'article',
    name: 'Artículo libre',
    description:
      'Artículo con sus propios componentes, en el orden que necesite. Es la del contenido traído del sitio anterior.',
  },
  category: {
    key: 'category',
    name: 'Listado',
    description: 'Portada de una categoría: título, introducción y tarjetas de sus páginas.',
  },
  home: fromSeed('home'),
  tour: fromSeed('tour'),
  claims: fromSeed('claims'),
}
function fromSeed(key: string) {
  const { slots, ...template } = seedTemplates.find(item => item.key === key)!
  return { ...template, slots: slots.map(component => ({ component })) }
}

type Id = number
type Problem = { source: string; kind: string; detail: string }

/** Nombre estable del archivo: lleva la carpeta de WordPress (año y mes), así dos «mapa.webp» no se confunden. */
const fileName = (url: string) =>
  decodeURIComponent(new URL(url).pathname)
    .replace(/^.*\/uploads\//, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .toLowerCase()

/** Sube cada imagen una sola vez, aunque la usen varias páginas e idiomas. */
function mediaLibrary(payload: Payload, problems: Problem[]) {
  const done = new Map<string, Promise<Id | null>>()
  const alts = new Map<Id, Partial<Record<SiteLocale, string>>>()

  async function upload(url: string, alt: string, source: string): Promise<Id | null> {
    const name = fileName(url)
    const saved = await payload.find({
      collection: 'media',
      ...system,
      depth: 0,
      limit: 1,
      where: { filename: { equals: name } },
    })
    if (saved.docs[0]) return saved.docs[0].id
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const data = Buffer.from(await response.arrayBuffer())
      const mimetype = response.headers.get('content-type')?.split(';')[0] ?? ''
      const doc = await payload.create({
        collection: 'media',
        ...system,
        data: { alt },
        file: { data, name, size: data.length, mimetype },
      })
      return doc.id
    } catch (error) {
      problems.push({
        source,
        kind: 'imagen-no-subida',
        detail: `${url}: ${error instanceof Error ? error.message : error}`,
      })
      return null
    }
  }

  return async (image: SourceImage, page: PlannedPage): Promise<Id | undefined> => {
    if (!image.alt) problems.push({ source: page.source, kind: 'imagen-sin-texto-alternativo', detail: image.url })
    const alt = image.alt || page.title
    if (!done.has(image.url)) done.set(image.url, upload(image.url, alt, page.source))
    const id = await done.get(image.url)!
    if (!id) return undefined
    const known = alts.get(id) ?? {}
    if (!known[page.locale]) {
      known[page.locale] = alt
      alts.set(id, known)
      await payload.update({ collection: 'media', id, ...system, data: { altTranslations: known } })
    }
    return id
  }
}

type Row = Record<string, unknown>
/** Lo que un componente nombra por su dirección y el CMS guarda por su identificador. */
type Lookup = {
  image: (image: SourceImage) => Promise<Id | undefined>
  category: (path: string) => Id | undefined
  pages: (paths: string[]) => Promise<Id[]>
  tourTemplate: Id
}

const isImage = (value: unknown): value is SourceImage =>
  Boolean(value) &&
  typeof value === 'object' &&
  Object.keys(value as object)
    .sort()
    .join() === 'alt,url'

/** Cambia cada imagen, a cualquier profundidad, por su archivo; en una lista, sin repetir y sin las que faltan. */
async function withMedia(value: unknown, lookup: Lookup): Promise<unknown> {
  if (isImage(value)) return lookup.image(value)
  if (Array.isArray(value)) {
    const images = value.length > 0 && value.every(isImage)
    const out: unknown[] = []
    for (const item of value) out.push(await withMedia(item, lookup))
    return images ? [...new Set(out.filter(Boolean))] : out
  }
  if (!value || typeof value !== 'object') return value
  const out: Row = {}
  for (const [key, item] of Object.entries(value)) out[key] = await withMedia(item, lookup)
  return out
}

async function components(blocks: Block[], lookup: Lookup): Promise<Row[]> {
  const out: Row[] = []
  for (const block of blocks) {
    if (block.blockType === 'rich-text') {
      const root = { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children: block.body }
      out.push({ ...block, body: { root } })
    } else if (block.blockType === 'table')
      out.push({
        ...block,
        columns: block.columns.map(text => ({ text })),
        rows: block.rows.map(cells => ({ cells: cells.join('\n') })),
      })
    else if (block.blockType === 'page-cards') {
      if (block.source === 'manual') out.push({ ...block, pages: await lookup.pages(block.pages) })
      else if (block.autoFrom === 'related') out.push({ ...block, autoTemplate: lookup.tourTemplate })
      else {
        const { category, ...rest } = block
        out.push({ ...rest, autoCategory: lookup.category(category) })
      }
    } else {
      const ready = (await withMedia(block, lookup)) as Row
      const lost =
        (block.blockType === 'image' && !ready.image) ||
        (block.blockType === 'gallery' && !(ready.images as Id[]).length)
      if (!lost) out.push(ready)
    }
  }
  return out
}

const payload = await getPayload({ config })
try {
  const original = JSON.parse(await readFile(path.join(folder, 'snapshot.json'), 'utf8')) as Snapshot
  const file = path.join(folder, 'correcciones.json')
  const corrections = existsSync(file) ? (JSON.parse(await readFile(file, 'utf8')) as Corrections) : {}
  const snapshot = correct(original, corrections)
  const sites = (await payload.find({ collection: 'sites', ...system, depth: 0, limit: 50 })).docs
  for (const { siteId, locale, url } of missingSites(process.env.WORDPRESS_SITES, sites)) {
    const [like] = sites
    const data = {
      name: `Illapa · ${{ en: 'English', es: 'Español', pt: 'Português' }[locale]}`,
      siteId,
      locale,
      url,
      logo: like?.logo,
      legalName: like?.legalName,
      email: like?.email,
      phone: like?.phone,
      whatsapp: like?.whatsapp,
      address: like?.address,
      social: like?.social?.map(({ network, url }) => ({ network, url })),
    } as RequiredDataFromCollectionSlug<'sites'>
    console.log(`${dryRun ? 'Se crearía' : 'Se crea'} el sitio ${siteId} (${url})`)
    sites.push(
      dryRun
        ? ({ ...data, id: 0 } as (typeof sites)[number])
        : await payload.create({ collection: 'sites', ...system, data }),
    )
  }
  const siteOf = (locale: SiteLocale) => {
    const found = sites.filter(site => site.locale === locale)
    if (found.length !== 1) throw new Error(`Hace falta un sitio, y solo uno, en «${locale}»; hay ${found.length}.`)
    return found[0]
  }
  const urls = { en: siteOf('en').url, es: siteOf('es').url, pt: siteOf('pt').url }
  const plan = planImport(snapshot, urls, id => {
    const file = path.join(folder, 'html', `${id}.html`)
    return existsSync(file) ? readFileSync(file, 'utf8') : undefined
  })
  const problems: Problem[] = []
  const totals = { creadas: 0, yaExistian: 0, conError: 0, descripciones: 0, titulos: 0, traducciones: 0, enlaces: 0 }

  // Antes de crear nada: una plantilla del equipo puede no tener sitio para todo lo que traen las páginas.
  const incoming = locales.flatMap(locale => plan.sites[locale].pages)
  const ready = new Map<TemplateKey, { id: Id; slots: Slot[] }>()
  for (const key of new Set<TemplateKey>([...incoming.map(page => page.template), 'tour'])) {
    const existing = await payload.find({
      collection: 'templates',
      ...system,
      limit: 1,
      where: { key: { equals: key } },
    })
    let doc = existing.docs[0]
    if (doc) {
      const { slots, added } = withRoomFor(
        doc.slots ?? [],
        (templates[key].slots ?? []).map(slot => slot.component),
        incoming.filter(page => page.template === key).map(page => page.blocks.map(block => block.blockType)),
      )
      if (added.length) {
        console.log(`${dryRun ? 'Se añadiría' : 'Se añade'} a la plantilla «${key}»: ${added.join(', ')}`)
        if (!dryRun)
          doc = await payload.update({
            collection: 'templates',
            id: doc.id,
            ...system,
            data: { slots } as Partial<RequiredDataFromCollectionSlug<'templates'>>,
          })
      }
    } else if (!dryRun)
      doc = await payload.create({
        collection: 'templates',
        ...system,
        data: templates[key] as RequiredDataFromCollectionSlug<'templates'>,
      })
    if (doc) ready.set(key, { id: doc.id, slots: slotsOf(doc) ?? [] })
  }

  if (!dryRun) {
    const media = mediaLibrary(payload, problems)
    for (const locale of locales) {
      const site = siteOf(locale)
      const { categories, pages } = plan.sites[locale]
      const wanted = pages.filter(page => !only || page.path.startsWith(only))
      const at = (value: string): Where => ({ and: [{ site: { equals: site.id } }, { path: { equals: value } }] })

      const ids = new Map<string, Id>()
      for (const category of categories) {
        if (!wanted.some(page => page.path.startsWith(category.path))) continue
        const found = await payload.find({
          collection: 'categories',
          ...system,
          depth: 0,
          limit: 1,
          where: at(category.path),
        })
        const { title, slug, description } = category
        const parent = category.parent ? ids.get(category.parent) : undefined
        const doc =
          found.docs[0] ??
          (await payload.create({
            collection: 'categories',
            ...system,
            data: { title, slug, description, parent, site: site.id },
          }))
        ids.set(category.path, doc.id)
      }

      const pagesAt = async (paths: string[]): Promise<Id[]> => {
        const found = await payload.find({
          collection: 'pages',
          ...system,
          depth: 0,
          limit: paths.length,
          where: { and: [{ site: { equals: site.id } }, { path: { in: paths } }] },
        })
        return paths.flatMap(value => found.docs.find(doc => doc.path === value)?.id ?? [])
      }

      // De cuatro en cuatro: las imágenes se convierten en el propio proceso.
      const create = async (queue: PlannedPage[]) =>
        Promise.all(
          Array.from({ length: 4 }, async () => {
            for (let page = queue.shift(); page; page = queue.shift()) {
              try {
                const found = await payload.count({ collection: 'pages', ...system, where: at(page.path) })
                if (found.totalDocs) {
                  totals.yaExistian++
                  if (page.template === 'home')
                    problems.push({ source: page.source, kind: 'portada-ya-existe', detail: 'se deja la del CMS' })
                  continue
                }
                const { id: template, slots } = ready.get(page.template)!
                const own = await components(page.blocks, {
                  image: image => media(image, page),
                  category: value => ids.get(value),
                  pages: pagesAt,
                  tourTemplate: ready.get('tour')!.id,
                })
                await payload.create({
                  collection: 'pages',
                  ...system,
                  draft: false,
                  data: {
                    title: page.title,
                    slug: page.slug || undefined,
                    home: page.template === 'home',
                    site: site.id,
                    template,
                    category: page.category ? ids.get(page.category) : undefined,
                    categoryIndex: page.categoryIndex,
                    excerpt: page.seo?.description?.slice(0, 300),
                    seo: page.seo && {
                      title: page.seo.title,
                      description: page.seo.description,
                      noindex: page.seo.noindex,
                    },
                    image: page.image ? await media(page.image, page) : undefined,
                    publishedAt: page.publishedAt,
                    translationKey: page.translationKey,
                    components: placeIn(slots, own as Placeable[]).blocks,
                    _status: 'published',
                  } as RequiredDataFromCollectionSlug<'pages'>,
                })
                totals.creadas++
                if (totals.creadas % 50 === 0) console.log(`${totals.creadas} páginas creadas…`)
              } catch (error) {
                totals.conError++
                const data = (error as { data?: unknown }).data
                problems.push({
                  source: page.source,
                  kind: 'no-importada',
                  detail: `${error instanceof Error ? error.message : error} ${data ? JSON.stringify(data).slice(0, 500) : ''}`,
                })
              }
            }
          }),
        )
      // Las que enlazan otras páginas a mano van al final, cuando esas ya existen.
      const linksOthers = (page: PlannedPage) =>
        page.blocks.some(block => block.blockType === 'page-cards' && block.source === 'manual')
      await create(wanted.filter(page => !linksOthers(page)))
      await create(wanted.filter(linksOthers))
      const { navigation } = plan.sites[locale]
      if (withNavigation && navigation)
        await payload.update({ collection: 'sites', id: site.id, ...system, data: navigation })
    }
  }

  // Descripciones que faltan en páginas que ya estaban. Con cambios sin publicar no se tocan: se publicarían.
  for (const [locale, paths] of Object.entries(corrections.fill ?? {}))
    for (const [value, description] of Object.entries(paths)) {
      const { id: site } = siteOf(locale as SiteLocale)
      const { docs } = await payload.find({
        collection: 'pages',
        ...system,
        depth: 0,
        limit: 1,
        draft: true,
        where: { and: [{ site: { equals: site } }, { path: { equals: value } }] },
      })
      const page = docs[0]
      if (!page) {
        // Una categoría sin portada propia: su descripción es la del listado.
        const listed = await payload.find({
          collection: 'categories',
          ...system,
          depth: 0,
          limit: 1,
          where: { and: [{ site: { equals: site } }, { path: { equals: value } }] },
        })
        const category = listed.docs[0]
        if (!category || category.description) continue
        totals.descripciones++
        if (!dryRun)
          await payload.update({ collection: 'categories', id: category.id, ...system, data: { description } })
        continue
      }
      if (page._status !== 'published' || page.seo?.description) continue
      totals.descripciones++
      if (!dryRun)
        await payload.update({
          collection: 'pages',
          id: page.id,
          ...system,
          data: { seo: { ...page.seo, description }, _status: 'published' },
        })
    }

  // Títulos para buscadores que se cambian a propósito, solo si nadie los ha tocado antes.
  for (const [locale, paths] of Object.entries(corrections.titles ?? {}))
    for (const [value, [was, title]] of Object.entries(paths)) {
      const { docs } = await payload.find({
        collection: 'pages',
        ...system,
        depth: 0,
        limit: 1,
        draft: true,
        where: { and: [{ site: { equals: siteOf(locale as SiteLocale).id } }, { path: { equals: value } }] },
      })
      const page = docs[0]
      if (!page || (page.seo?.title || page.title) !== was) continue
      if (page._status !== 'published') {
        problems.push({ source: value, kind: 'titulo-en-borrador', detail: title })
        continue
      }
      totals.titulos++
      if (!dryRun)
        await payload.update({
          collection: 'pages',
          id: page.id,
          ...system,
          data: { seo: { ...page.seo, title }, _status: 'published' },
        })
    }

  // Páginas que ya estaban: su versión en los otros idiomas y los enlaces al sitio anterior.
  for (const locale of linked) {
    const pagesOf = async (site: Id) => {
      const found = await payload.find({
        collection: 'pages',
        ...system,
        depth: 0,
        pagination: false,
        where: { and: [{ site: { equals: site } }, { _status: { equals: 'published' } }] },
        select: { path: true, title: true, translationKey: true },
      })
      return found.docs.flatMap(({ id, path, title, translationKey }) =>
        path ? [{ id, path, title, translationKey }] : [],
      )
    }
    const site = siteOf(locale)
    const own = await pagesOf(site.id)
    const others = await Promise.all(
      sites.filter(other => other.id !== site.id && other.id).map(other => pagesOf(other.id)),
    )
    const shared = new Set(others.flat().flatMap(page => page.translationKey ?? []))
    const redirects = await payload.find({
      collection: 'redirects',
      ...system,
      depth: 0,
      pagination: false,
      where: { site: { equals: site.id } },
    })
    const resolve = resolver(own, redirects.docs)
    // Un enlace también puede llevar a un listado de categoría, que no es una página propia.
    const categories = await payload.find({
      collection: 'categories',
      ...system,
      depth: 0,
      pagination: false,
      where: { site: { equals: site.id } },
      select: { path: true, title: true },
    })
    const listings = categories.docs.flatMap(({ id, path, title }) => (path ? [{ id, path, title }] : []))
    const resolveLink = resolver([...listings, ...own], redirects.docs)
    const { keys, lost } = translationKeys(plan.sites[locale].pages, resolve, shared)
    totals.traducciones += keys.size
    for (const path of lost) problems.push({ source: path, kind: 'traduccion-sin-pagina', detail: `en «${locale}»` })
    if (!dryRun) for (const [id, key] of keys) await linkTranslation({ payload }, id, key)

    const follow = linker(snapshot, locale, urls)
    const old = new RegExp(
      `^(https?://(www\\.)?${new URL(snapshot.origin).host.replace(/^www\./, '')}(/|$)|/${locale}/)`,
    )
    for (const { id, path: at } of own) {
      const page = await payload.findByID({ collection: 'pages', id, ...system, depth: 0, draft: true })
      const { value, changed } = relink(page.components, url => {
        if (!old.test(url)) return undefined
        // Primero la dirección tal cual, que puede tener su propia redirección; después, sin el idioma delante.
        for (const address of new Set([url, url.replace(new RegExp(`^/${locale}/`), '/')])) {
          const target = follow(address)?.url
          const found = target?.startsWith('/') && resolveLink(target.split('#')[0])
          if (found) return { url: found.path + (/#[\w-]+$/.exec(url)?.[0] ?? ''), title: found.title }
        }
        problems.push({ source: at, kind: 'enlace-antiguo', detail: url })
        return undefined
      })
      if (!changed) continue
      // Con cambios sin publicar no se toca: se publicarían.
      if (page._status !== 'published') {
        problems.push({ source: at, kind: 'enlace-en-borrador', detail: `${changed}` })
        continue
      }
      totals.enlaces += changed
      if (!dryRun)
        await payload.update({
          collection: 'pages',
          id,
          ...system,
          data: { components: value, _status: 'published' },
        })
    }
  }

  for (const { pages } of Object.values(plan.sites))
    for (const page of pages) for (const warning of page.warnings) problems.push({ source: page.source, ...warning })
  const planned = Object.fromEntries(Object.entries(plan.sites).map(([locale, site]) => [locale, site.pages.length]))
  const kinds: Record<string, number> = {}
  for (const { kind } of problems) kinds[kind] = (kinds[kind] ?? 0) + 1
  await mkdir(folder, { recursive: true })
  await writeFile(
    path.join(folder, 'informe.json'),
    JSON.stringify({ planned, totals, kinds, pending: plan.pending, problems }, null, 2),
  )
  console.log('Previstas:', planned, 'Resultado:', totals)
  console.log('Pendientes de otra vía:', plan.pending.length, 'Avisos:', kinds)
} finally {
  await payload.destroy()
}
process.exit(0)
