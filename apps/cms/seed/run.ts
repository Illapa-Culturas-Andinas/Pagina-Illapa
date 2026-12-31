import { getPayload, type Payload, type RequiredDataFromCollectionSlug } from 'payload'
import config from '../src/payload.config.ts'
import { lexical } from '../src/catalog/shared/richText.ts'
import { hasLinks, withLinks } from './content/links.ts'
import {
  company,
  contentFor,
  images,
  imageUrl,
  siteDefinitions,
  templates,
  type ImageKey,
  type SeedBlock,
  type SeedLink,
} from './content/index.ts'

/**
 * Siembra inicial (idempotente): `pnpm --filter @platform/cms seed`.
 *   - Crea el administrador si aún no hay usuarios (SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD).
 *   - Crea un editor de demostración del sitio en español si se indican SEED_EDITOR_EMAIL y
 *     SEED_EDITOR_PASSWORD.
 *   - Si no hay sitios, crea los tres mercados, las plantillas y el contenido de ejemplo.
 * Es trabajo del sistema: usa `overrideAccess` a propósito.
 */
type Id = number
type Row = Record<string, unknown>

async function createUsers(payload: Payload) {
  const email = process.env.SEED_ADMIN_EMAIL,
    password = process.env.SEED_ADMIN_PASSWORD
  const { totalDocs } = await payload.count({ collection: 'users', overrideAccess: true })
  if (!totalDocs) {
    if (!email || !password || password.length < 12)
      throw new Error(
        'Defina SEED_ADMIN_EMAIL e SEED_ADMIN_PASSWORD (12 caracteres o más) para crear el administrador.',
      )
    await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: { name: 'Administrador', email, password, role: 'admin' },
    })
    console.log(`Administrador creado: ${email}`)
  }
}

async function createEditor(payload: Payload, site: Id) {
  const email = process.env.SEED_EDITOR_EMAIL,
    password = process.env.SEED_EDITOR_PASSWORD
  if (!email || !password) return
  const existing = await payload.count({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  })
  if (existing.totalDocs) return
  await payload.create({
    collection: 'users',
    overrideAccess: true,
    data: { name: 'Editor de demostración', email, password, role: 'editor', sites: [site] },
  })
  console.log(`Editor creado: ${email}`)
}

/** Descarga las imágenes de la demostración a la biblioteca. Una que falle se omite: el contenido sigue siendo válido sin ella. */
async function uploadImages(payload: Payload): Promise<Partial<Record<ImageKey, Id>>> {
  const media: Partial<Record<ImageKey, Id>> = {}
  const keys = Object.keys(images) as ImageKey[]
  for (let start = 0; start < keys.length; start += 6) {
    await Promise.all(
      keys.slice(start, start + 6).map(async key => {
        try {
          const response = await fetch(imageUrl(key), { signal: AbortSignal.timeout(30000) })
          if (!response.ok) throw new Error(`HTTP ${response.status}`)
          const data = Buffer.from(await response.arrayBuffer())
          const name = images[key][0].split('/').pop()!
          const doc = await payload.create({
            collection: 'media',
            overrideAccess: true,
            data: { alt: images[key][1] },
            file: {
              data,
              name,
              size: data.length,
              mimetype: response.headers.get('content-type')?.split(';')[0] || 'image/webp',
            },
          })
          media[key] = doc.id
        } catch (error) {
          console.warn(`Imagen omitida (${key}): ${error instanceof Error ? error.message : error}`)
        }
      }),
    )
  }
  return media
}

/** Lo que un bloque de siembra nombra por su clave y hay que cambiar por su identificador. */
type Refs = {
  media: Partial<Record<ImageKey, Id>>
  pages: Record<string, Id>
  templates: Record<string, Id>
  categories: Record<string, Id>
  /** Rutas ya conocidas de páginas y categorías, para los enlaces dentro de un texto. */
  paths: Record<string, string>
}

/** Convierte un bloque de siembra en datos de Payload: claves → identificadores, texto → editor. */
function blockData(block: Row, refs: Refs): Row {
  const { media, pages } = refs
  const out: Row = {}
  for (const [key, value] of Object.entries(block)) {
    if (key === 'image' || key === 'advisorImage') out[key] = media[value as ImageKey]
    else if (key === 'images') out[key] = (value as ImageKey[]).flatMap(item => media[item] ?? [])
    else if (key === 'body')
      out[key] = withLinks(lexical(...(value as Parameters<typeof lexical>)), item => refs.paths[item])
    else if (key === 'pages') out[key] = (value as string[]).flatMap(item => pages[item] ?? [])
    else if (key === 'autoTemplate') out[key] = refs.templates[value as string]
    else if (key === 'autoCategory') out[key] = refs.categories[value as string]
    else if (Array.isArray(value))
      out[key] = value.map(item => (item && typeof item === 'object' ? blockData(item as Row, refs) : item))
    else out[key] = value
  }
  return out
}

/** Asigna cada bloque a la ranura de su plantilla (por tipo y en orden). */
function inSlots(blocks: SeedBlock[], slots: { id?: string | null; component: string }[], refs: Refs) {
  const pending = [...blocks]
  return slots.flatMap(slot => {
    const index = pending.findIndex(block => block.blockType === slot.component)
    if (index < 0) return []
    const [block] = pending.splice(index, 1)
    return [{ ...blockData(block, refs), slotId: slot.id }]
  })
}

async function seedSite(
  payload: Payload,
  definition: (typeof siteDefinitions)[number],
  media: Partial<Record<ImageKey, Id>>,
  templateDocs: Record<string, { id: Id; slots: { id?: string | null; component: string }[] }>,
) {
  const content = contentFor(definition.locale)
  const site = await payload.create({
    collection: 'sites',
    overrideAccess: true,
    data: {
      name: definition.name,
      siteId: definition.siteId,
      locale: definition.locale,
      url: (process.env[definition.urlVariable] || definition.localUrl).replace(/\/+$/, ''),
      legalName: company.legalName,
      tagline: content.tagline,
      logo: media.logo,
      email: company.email,
      phone: company.phone,
      whatsapp: company.whatsapp,
      address: company.address,
      social: company.social.map(item => ({ ...item })),
    },
  })

  const categories: Record<string, { id: Id; path: string }> = {}
  for (const category of content.categories) {
    const doc = await payload.create({
      collection: 'categories',
      overrideAccess: true,
      data: {
        title: category.title,
        slug: category.slug,
        site: site.id,
        parent: category.parent ? categories[category.parent].id : undefined,
        description: category.description,
        image: category.image ? media[category.image] : undefined,
      },
    })
    categories[category.key] = { id: doc.id, path: doc.path! }
  }

  // Primero las páginas sin sus tarjetas ni enlaces (se enlazan entre sí); después, con ellos.
  const pages: Record<string, Id> = {},
    paths: Record<string, string> = {}
  const refs = (known: Record<string, Id>): Refs => ({
    media,
    pages: known,
    templates: Object.fromEntries(Object.entries(templateDocs).map(([key, doc]) => [key, doc.id])),
    categories: Object.fromEntries(Object.entries(categories).map(([key, doc]) => [key, doc.id])),
    paths: { ...Object.fromEntries(Object.entries(categories).map(([key, doc]) => [key, doc.path])), ...paths },
  })
  for (const page of content.pages) {
    const template = templateDocs[page.template]
    const doc = await payload.create({
      collection: 'pages',
      overrideAccess: true,
      draft: false,
      data: {
        title: page.title,
        slug: page.slug,
        home: Boolean(page.home),
        site: site.id,
        template: template.id,
        category: page.category ? categories[page.category].id : undefined,
        categoryIndex: Boolean(page.categoryIndex),
        topics: (page.topics ?? []).map(key => categories[key].id),
        byline: page.byline
          ? { ...page.byline, reviewedAt: page.byline.reviewedAt && new Date(page.byline.reviewedAt).toISOString() }
          : undefined,
        excerpt: page.excerpt,
        image: media[page.image],
        publishedAt: page.publishedAt ? new Date(page.publishedAt).toISOString() : undefined,
        // Misma clave en los tres sitios: son la misma página en distinto idioma (hreflang).
        translationKey: page.key,
        components: inSlots(page.blocks, template.slots, refs({})),
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'pages'>,
    })
    pages[page.key] = doc.id
    paths[page.key] = doc.path!
  }
  for (const page of content.pages) {
    if (!page.blocks.some(block => (Array.isArray(block.pages) && block.pages.length) || hasLinks(block.body))) continue
    await payload.update({
      collection: 'pages',
      id: pages[page.key],
      overrideAccess: true,
      draft: false,
      data: {
        components: inSlots(page.blocks, templateDocs[page.template].slots, refs(pages)),
        _status: 'published',
      } as RequiredDataFromCollectionSlug<'pages'>,
    })
  }

  const target = (item: SeedLink) =>
    item.page ? paths[item.page] : item.category ? categories[item.category].path : item.url!
  const link = (item: SeedLink) => ({ label: item.label, url: target(item) })
  await payload.update({
    collection: 'sites',
    id: site.id,
    overrideAccess: true,
    data: {
      menu: content.menu.map(item => ({
        label: item.label,
        url: target(item),
        image: item.image ? media[item.image] : undefined,
        text: item.text,
        children: (item.children ?? []).map(link),
      })),
      secondaryMenu: content.secondaryMenu.map(link),
      headerButton: link(content.headerButton),
      footerAbout: content.footer.about,
      footerLegal: content.footer.legal,
      footerColumns: content.footer.columns.map(column => ({ title: column.title, links: column.links.map(link) })),
    },
  })
  console.log(`Sitio sembrado: ${definition.siteId} (${content.pages.length} páginas)`)
  return site.id
}

const payload = await getPayload({ config })
try {
  await createUsers(payload)
  const sites = await payload.count({ collection: 'sites', overrideAccess: true })
  if (sites.totalDocs) {
    console.log('Ya hay sitios: no se siembra contenido.')
  } else {
    const media = await uploadImages(payload)
    const templateDocs: Parameters<typeof seedSite>[3] = {}
    for (const template of templates) {
      const doc = await payload.create({
        collection: 'templates',
        overrideAccess: true,
        data: {
          name: template.name,
          key: template.key,
          description: template.description,
          slots: template.slots.map(component => ({ component })),
        },
      })
      templateDocs[template.key] = { id: doc.id, slots: doc.slots ?? [] }
    }
    const ids: Record<string, Id> = {}
    for (const definition of siteDefinitions)
      ids[definition.siteId] = await seedSite(payload, definition, media, templateDocs)
    // Las áreas las crea la migración, antes de que haya sitios.
    await payload.update({
      collection: 'areas',
      where: { sites: { exists: false } },
      overrideAccess: true,
      data: { sites: Object.values(ids) },
    })
    await createEditor(payload, ids['illapa-es'])
  }
} finally {
  await payload.destroy()
}
process.exit(0)
