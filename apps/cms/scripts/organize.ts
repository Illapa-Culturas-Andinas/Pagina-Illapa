import { readFile } from 'node:fs/promises'
import { getPayload, type Where } from 'payload'
import config from '../src/payload.config.ts'
import { slotsOf, type Block } from '../src/collections/pages/composition.ts'
import { idOf } from '../src/shared/access.ts'
import { relink } from '../wordpress/relink.ts'

/**
 * Ordena el contenido de un sitio según una lista que aprobó el equipo (`organize/<idioma>.json`): nombres cortos de
 * categorías con su título para Google, páginas repetidas, páginas que cambian de sección y fichas de tour que
 * estaban como artículo. Después actualiza los enlaces del sitio. Se puede repetir: lo que ya está, no se toca.
 * Una página con cambios sin publicar se salta y se avisa: guardarla los publicaría.
 *
 *   ORGANIZE_LOCALE=es pnpm --filter @platform/cms content:organize      (solo el informe)
 *   ORGANIZE_LOCALE=es ORGANIZE_APPLY=true pnpm --filter @platform/cms content:organize
 */
type Fields = Record<string, unknown> & { paragraphs?: string[]; items?: (string | string[])[] }
type Plan = {
  /** Dirección de la categoría: nombre de hoy, nombre corto y título de su página. */
  names: Record<string, [was: string, name: string, heading: string]>
  /** Página que se retira a la papelera: la que se queda y a la que redirige. */
  duplicates: Record<string, string>
  /** Categoría a la que pasan estas páginas. */
  moves: Record<string, string[]>
  /** Ficha de cada tour, por bloque de su plantilla (`rich-text:2`, el segundo de ese tipo). */
  tours: Record<string, Record<string, Fields>>
}

const locale = process.env.ORGANIZE_LOCALE ?? ''
if (!/^(en|es|pt)$/.test(locale)) throw new Error('Defina ORGANIZE_LOCALE: en, es o pt')
const apply = process.env.ORGANIZE_APPLY === 'true'
const plan = JSON.parse(await readFile(new URL(`./organize/${locale}.json`, import.meta.url), 'utf8')) as Plan
const payload = await getPayload({ config })
const system = { overrideAccess: true, depth: 0, context: { skipActivity: true } } as const

const sites = await payload.find({ collection: 'sites', ...system, where: { locale: { equals: locale } } })
if (sites.docs.length !== 1) throw new Error(`Se esperaba un sitio en «${locale}» y hay ${sites.docs.length}`)
const site = sites.docs[0]
const at = (path: string): Where => ({ and: [{ site: { equals: site.id } }, { path: { equals: path } }] })
const counts = { nombres: 0, repetidas: 0, movidas: 0, tours: 0, enlaces: 0, avisos: 0 }
const warn = (text: string) => {
  counts.avisos++
  console.warn(`AVISO ${text}`)
}
const categoryAt = async (path: string) =>
  (await payload.find({ collection: 'categories', ...system, limit: 1, where: at(path) })).docs[0]
const pageAt = async (path: string) =>
  (await payload.find({ collection: 'pages', ...system, limit: 1, draft: true, where: at(path) })).docs[0]
/** La página, si se puede guardar sin publicar un borrador de otra persona. */
async function editable(path: string) {
  const page = await pageAt(path)
  if (page?._status === 'published') return page
  if (page) warn(`${path}: tiene cambios sin publicar`)
  return undefined
}
/** Dirección antigua y la que la sustituye. */
const moved = new Map<string, string>()

for (const [path, [was, title, heading]] of Object.entries(plan.names)) {
  const category = await categoryAt(path)
  if (!category) warn(`${path}: no existe la categoría`)
  else if (category.title === title && category.heading) continue
  else if (category.title !== was) warn(`${path}: ahora se llama «${category.title}»`)
  else {
    counts.nombres++
    console.log(`${path}: «${was}» pasa a «${title}»`)
    if (apply) await payload.update({ collection: 'categories', id: category.id, ...system, data: { title, heading } })
  }
}

for (const [path, keep] of Object.entries(plan.duplicates)) {
  moved.set(path, keep)
  const page = await editable(path)
  const kept = await pageAt(keep)
  if (!page) continue
  if (kept?._status !== 'published') {
    warn(`${keep}: no está publicada; ${path} se queda`)
    continue
  }
  counts.repetidas++
  console.log(`${path}: a la papelera; lleva a ${keep}`)
  if (!apply) continue
  const from: Where = { and: [{ site: { equals: site.id } }, { from: { equals: path } }] }
  await payload.delete({ collection: 'redirects', ...system, where: from })
  await payload.update({
    collection: 'redirects',
    ...system,
    where: { and: [{ site: { equals: site.id } }, { to: { equals: path } }] },
    data: { to: keep },
  })
  await payload.create({ collection: 'redirects', ...system, data: { site: site.id, from: path, to: keep } })
  await payload.update({
    collection: 'pages',
    id: page.id,
    ...system,
    data: { _status: 'draft', deletedAt: new Date().toISOString() },
  })
  // Si solo la retirada estaba unida a su versión en otros idiomas, la unión pasa a la que se queda.
  const others = async (key?: string | null) =>
    key
      ? (
          await payload.count({
            collection: 'pages',
            overrideAccess: true,
            where: { and: [{ translationKey: { equals: key } }, { site: { not_equals: site.id } }] },
          })
        ).totalDocs
      : 0
  if ((await others(page.translationKey)) && !(await others(kept.translationKey)))
    await payload.update({
      collection: 'pages',
      id: kept.id,
      ...system,
      data: { translationKey: page.translationKey, _status: 'published' },
    })
}

for (const [section, paths] of Object.entries(plan.moves)) {
  const category = await categoryAt(section)
  if (!category) {
    warn(`${section}: no existe la categoría`)
    continue
  }
  for (const path of paths) {
    const target = `${section}${path.split('/').filter(Boolean).at(-1)}/`
    const page = await editable(path)
    const taken = await pageAt(target)
    if (!page) {
      if (taken) moved.set(path, target)
      else warn(`${path}: no se pudo mover`)
    } else if (taken) warn(`${target}: esa dirección ya está ocupada`)
    else {
      moved.set(path, target)
      counts.movidas++
      console.log(`${path} pasa a ${target}`)
      // Al guardarse, la página deja la redirección de su dirección antigua.
      if (apply)
        await payload.update({
          collection: 'pages',
          id: page.id,
          ...system,
          data: { category: category.id, _status: 'published' },
        })
    }
  }
}

const paragraph = (text: string) => ({
  type: 'paragraph',
  version: 1,
  format: '' as const,
  indent: 0,
  direction: 'ltr' as const,
  children: [{ type: 'text', version: 1, text, format: 0, mode: 'normal', style: '', detail: 0 }],
})
/** Los campos de un bloque tal como los guarda Payload, a partir de la forma corta de la lista. */
function stored({ paragraphs, items, included, excluded, ...fields }: Fields) {
  const lines = (values: unknown) => (Array.isArray(values) ? values.map(text => ({ text })) : undefined)
  return {
    ...fields,
    ...(paragraphs && {
      body: {
        root: {
          type: 'root',
          version: 1,
          format: '' as const,
          indent: 0,
          direction: 'ltr' as const,
          children: paragraphs.map(paragraph),
        },
      },
    }),
    ...(items && {
      items: items.map(item => (Array.isArray(item) ? { question: item[0], answer: item[1] } : { text: item })),
    }),
    ...(included ? { included: lines(included) } : {}),
    ...(excluded ? { excluded: lines(excluded) } : {}),
  }
}

const template = (
  await payload.find({ collection: 'templates', ...system, limit: 1, where: { key: { equals: 'tour' } } })
).docs[0]
// El contacto y los tours relacionados son iguales en todas las fichas: se toman de otra del mismo sitio.
const sample = (
  await payload.find({
    collection: 'pages',
    ...system,
    limit: 1,
    where: {
      and: [{ site: { equals: site.id } }, { template: { equals: template.id } }, { _status: { equals: 'published' } }],
    },
  })
).docs[0]
const shared = (slotId: string) => {
  const block = sample?.components?.find(item => item.slotId === slotId)
  return block && ['contact', 'page-cards'].includes(block.blockType)
    ? [JSON.parse(JSON.stringify(block, (key, value) => (key === 'id' ? undefined : value))) as Block]
    : []
}
for (const [path, sheet] of Object.entries(plan.tours)) {
  const page = await editable(path)
  if (!page || idOf(page.template) === template.id) continue
  // Las fotos que la página ya tenía pasan a su galería, sin repetir.
  const photos = new Set<number>()
  for (const block of page.components ?? []) {
    if (block.blockType === 'image') photos.add(idOf(block.image)!)
    if (block.blockType === 'gallery') for (const photo of block.images ?? []) photos.add(idOf(photo)!)
  }
  photos.delete(null as never)
  photos.delete(undefined as never)
  const seen = new Map<string, number>()
  const components = (slotsOf(template) ?? []).flatMap(({ id: slotId, component }): Block[] => {
    const nth = (seen.get(component) ?? 0) + 1
    seen.set(component, nth)
    const fields = sheet[nth > 1 ? `${component}:${nth}` : component]
    if (component === 'hero')
      return [{ blockType: component, slotId, heading: page.title, text: page.excerpt, image: page.image }]
    if (component === 'gallery' && photos.size) return [{ blockType: component, slotId, images: [...photos] }]
    return fields ? [{ blockType: component, slotId, ...stored(fields) }] : shared(slotId)
  })
  counts.tours++
  console.log(`${path}: ficha de tour con ${components.length} bloques y ${photos.size} fotos`)
  if (apply)
    await payload.update({
      collection: 'pages',
      id: page.id,
      ...system,
      data: {
        template: template.id,
        components: components as unknown as typeof page.components,
        _status: 'published',
      },
    })
}

/** Dirección de hoy de un enlace a una página movida, escrito entero o solo con su ruta. */
const today = (url: string) => {
  const [address, rest = ''] = url.split(/(?=[?#])/, 2)
  const path = address.startsWith(site.url) ? address.slice(site.url.replace(/\/+$/, '').length) : address
  const to = moved.get(path.endsWith('/') ? path : `${path}/`)
  return to ? { url: to + rest, title: url } : undefined
}
const { docs: pages } = await payload.find({
  collection: 'pages',
  ...system,
  pagination: false,
  draft: true,
  where: { site: { equals: site.id } },
})
for (const page of pages) {
  const { value, changed } = relink(page.components, today)
  if (!changed) continue
  if (page._status !== 'published') {
    warn(`${page.path}: ${changed} enlaces antiguos en un borrador`)
    continue
  }
  counts.enlaces += changed
  if (apply)
    await payload.update({
      collection: 'pages',
      id: page.id,
      ...system,
      data: { components: value, _status: 'published' },
    })
}
const { menu, footerColumns } = site
const navigation = relink({ menu, footerColumns }, today)
if (navigation.changed) {
  counts.enlaces += navigation.changed
  if (apply)
    await payload.update({
      collection: 'sites',
      id: site.id,
      ...system,
      data: navigation.value,
    })
}

console.log(apply ? 'Hecho:' : 'Se haría:', counts)
await payload.destroy()
process.exit(0)
