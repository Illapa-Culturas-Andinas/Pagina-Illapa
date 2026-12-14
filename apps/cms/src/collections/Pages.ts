import { ValidationError, type CollectionConfig, type PayloadRequest } from 'payload'
import { idOf, inMySites, signedIn } from '../access/roles.ts'
import { componentBlocks } from '../content/blocks.ts'
import { pagePath, reservedSegments, slugify } from '../content/paths.ts'
import { previewToken } from '../content/previewToken.ts'
import { tracked } from '../hooks/activity.ts'
import { composed } from '../hooks/composition.ts'
import { copyToSite, pruneEmptyDrafts, redirectOldPath, requireApproval } from '../hooks/pages.ts'
import { activeSiteFilter, requireOwnSite, siteField } from '../hooks/site.ts'
import { l } from '../i18n.ts'

/** Dirección de la vista previa en la web del sitio. La web renderiza; el CMS solo la enmarca. */
export async function previewUrl(data: Record<string, unknown>, req: PayloadRequest): Promise<string | null> {
  const site = idOf(data.site)
  if (!data.id || !site) return null
  const { url, siteId } = await req.payload.findByID({ collection: 'sites', id: site, req, overrideAccess: true, depth: 0, select: { url: true, siteId: true } })
  const target = new URL(`/preview/${siteId}/`, new URL(url).origin)
  target.searchParams.set('id', String(data.id))
  target.searchParams.set('token', previewToken(req.payload.secret, Number(data.id)))
  return target.toString()
}

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: l('Página', 'Page', 'Página'), plural: l('Páginas', 'Pages', 'Páginas') },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'path', 'template', '_status', 'updatedAt'],
    group: l('Contenido', 'Content', 'Conteúdo'),
    baseListFilter: activeSiteFilter,
    livePreview: { url: ({ data, req }) => previewUrl(data, req) },
    preview: (data, { req }) => previewUrl(data, req),
  },
  // Borradores con autoguardado (la vista previa se actualiza sola) y publicación programada.
  versions: { maxPerDoc: 25, drafts: { autosave: { interval: 1500 }, schedulePublish: true } },
  endpoints: [copyToSite],
  // Sin sesión no se lee nada por la API del panel: el público recibe solo la proyección de src/public.
  access: { read: inMySites, create: signedIn, update: inMySites, delete: inMySites },
  hooks: {
    afterDelete: tracked('pages').afterDelete,
    afterChange: [...tracked('pages').afterChange, redirectOldPath, pruneEmptyDrafts],
    beforeValidate: [requireOwnSite, async ({ data, originalDoc, req }) => {
      if (!data) return data
      const merged = { ...originalDoc, ...data }
      data.slug = slugify(data.slug || merged.slug || merged.title || '')
      if (!merged.home && !data.slug) return data // borrador aún sin título
      const categoryId = idOf(merged.category)
      const category = categoryId ? await req.payload.findByID({ collection: 'categories', id: categoryId, req, overrideAccess: true, depth: 0, disableErrors: true }) : null
      if (!merged.home && !category && reservedSegments.includes(data.slug)) throw new ValidationError({ errors: [{ path: 'slug', message: 'Ese nombre está reservado por la web.' }] })
      data.path = pagePath({ home: merged.home, slug: data.slug }, category?.path ?? null)
      // Una ruta, una página: en cada sitio no puede repetirse.
      const { docs } = await req.payload.find({ collection: 'pages', req, overrideAccess: true, depth: 0, limit: 1, draft: true, select: { title: true },
        where: { and: [{ site: { equals: idOf(merged.site) } }, { path: { equals: data.path } }, ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : [])] } })
      if (docs.length) throw new ValidationError({ errors: [{ path: merged.home ? 'home' : 'slug', message: `La ruta ${data.path} ya la usa «${docs[0].title}».` }] })
      return data
    }],
    // Al guardar, la página queda con un bloque por componente de su plantilla.
    beforeChange: [requireApproval, async ({ data, originalDoc, req }) => {
      const template = data.template === undefined ? originalDoc?.template : data.template
      data.components = await composed(req, idOf(template), data.components ?? originalDoc?.components)
      if (data._status === 'published' && !data.publishedAt && !originalDoc?.publishedAt) data.publishedAt = new Date().toISOString()
      return data
    }],
  },
  fields: [
    { name: 'title', label: l('Título', 'Title', 'Título'), type: 'text', required: true },
    { type: 'tabs', tabs: [
      { label: l('Contenido', 'Content', 'Conteúdo'), fields: [
        { name: 'template', label: l('Plantilla', 'Template', 'Modelo'), type: 'relationship', relationTo: 'templates',
          admin: { description: l(
            'Al elegir una plantilla aparecen sus componentes, en su orden; usted completa el contenido de cada uno. Sin plantilla, la página es libre.',
            'Choosing a template brings in its components, in order; you fill in each one. Without a template the page is free-form.',
            'Ao escolher um modelo aparecem seus componentes, na ordem; você preenche cada um. Sem modelo, a página é livre.') } },
        { name: 'templateLock', type: 'ui', admin: { components: { Field: '/admin/TemplateLock#TemplateLock' } } },
        { name: 'components', label: l('Componentes', 'Components', 'Componentes'), type: 'blocks', blocks: componentBlocks, maxRows: 60,
          labels: { singular: l('Componente', 'Component', 'Componente'), plural: l('Componentes', 'Components', 'Componentes') },
          admin: { initCollapsed: true },
          // Al leer, el orden es siempre el vigente de la plantilla: reordenarla cambia todas sus páginas.
          hooks: { afterRead: [({ value, siblingData, req }) => composed(req, idOf(siblingData?.template), value)] } },
      ] },
      { label: l('Resumen y SEO', 'Summary and SEO', 'Resumo e SEO'), fields: [
        { name: 'excerpt', label: l('Resumen', 'Excerpt', 'Resumo'), type: 'textarea', maxLength: 300,
          admin: { description: l('Se muestra en tarjetas y listados.', 'Shown on cards and listings.', 'Exibido em cartões e listagens.') } },
        { name: 'image', label: l('Imagen principal', 'Main image', 'Imagem principal'), type: 'upload', relationTo: 'media' },
        { name: 'seo', label: 'SEO', type: 'group', fields: [
          { name: 'title', label: l('Título para buscadores', 'Search title', 'Título para buscadores'), type: 'text', maxLength: 70 },
          { name: 'description', label: l('Descripción para buscadores', 'Search description', 'Descrição para buscadores'), type: 'textarea', maxLength: 170 },
          { name: 'noindex', label: l('No indexar esta página', 'Do not index this page', 'Não indexar esta página'), type: 'checkbox', defaultValue: false },
        ] },
      ] },
    ] },
    siteField,
    { name: 'home', label: l('Es la portada del sitio', 'This is the site home page', 'É a página inicial do site'), type: 'checkbox', defaultValue: false, admin: { position: 'sidebar' } },
    { name: 'category', label: l('Categoría', 'Category', 'Categoria'), type: 'relationship', relationTo: 'categories',
      filterOptions: ({ data }) => ({ site: { equals: idOf(data?.site) ?? 0 } }),
      admin: { position: 'sidebar', condition: data => !data?.home } },
    { name: 'slug', label: 'Slug', type: 'text', index: true,
      admin: { position: 'sidebar', condition: data => !data?.home, description: l('Se genera a partir del título si lo deja vacío.', 'Generated from the title when left empty.', 'Gerado a partir do título se ficar vazio.') } },
    { name: 'path', label: l('Ruta pública', 'Public path', 'Caminho público'), type: 'text', index: true, admin: { position: 'sidebar', readOnly: true } },
    { name: 'reviewRequested', type: 'checkbox', defaultValue: false, index: true,
      label: l('Lista para revisar', 'Ready for review', 'Pronta para revisão'),
      admin: { position: 'sidebar', description: l('Si su sitio exige aprobación, un administrador publicará la página.', 'If your site requires approval, an administrator will publish the page.', 'Se o seu site exige aprovação, um administrador publicará a página.') } },
    { name: 'copy', type: 'ui', admin: { position: 'sidebar', components: { Field: '/admin/CopyToSite#CopyToSite' } } },
    // Enlaza la misma página en los distintos sitios (la fija la copia entre sitios).
    { name: 'translationKey', type: 'text', index: true, admin: { hidden: true } },
    { name: 'publishedAt', label: l('Fecha de publicación', 'Publication date', 'Data de publicação'), type: 'date', admin: { position: 'sidebar', date: { pickerAppearance: 'dayOnly' } } },
  ],
}
